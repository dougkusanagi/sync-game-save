package core

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// doisPCs deixa A com o jogo aberto e B com uma versão enviada nesse meio tempo.
func doisPCs(t *testing.T) (a, b Engine) {
	t.Helper()
	dir := t.TempDir()
	a, b = enginePC(dir, "A", 1000), enginePC(dir, "B", 1100)
	jogarEFechar(t, a, "comum")
	if _, err := b.BeforeLaunch(false); err != nil {
		t.Fatal(err)
	}
	if err := ReleaseLock(b.GameDir, "B"); err != nil {
		t.Fatal(err)
	}
	a.Now = 2000
	if _, err := a.BeforeLaunch(false); err != nil {
		t.Fatal(err)
	}
	// A trava de A ainda não chegou a B.
	if err := os.Remove(filepath.Join(a.GameDir, "lock.json")); err != nil {
		t.Fatal(err)
	}
	b.Now = 2100
	jogarEFechar(t, b, "progresso de B")
	enginePut(t, a, "progresso de A")
	a.Now = 2200
	return a, b
}

func estadoDoSave(t *testing.T, e Engine) SaveStatus {
	t.Helper()
	local, err := ScanRoots(e.Roots)
	if err != nil {
		t.Fatal(err)
	}
	s, _, err := e.SaveState(local)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestFecharNaoTomaOLugarDaVersaoDeOutroPC(t *testing.T) {
	a, b := doisPCs(t)
	if created, err := a.afterExit(nil, noSleep, false); created || !errors.Is(err, ErrCloudChanged) {
		t.Fatal(created, err)
	}
	if head, err := ReadHead(a.GameDir); err != nil || head.Device != "B" || engineGet(t, a) != "progresso de A" {
		t.Fatal(head, err)
	}
	if l, err := ReadLock(a.GameDir); err != nil || l != nil {
		t.Fatal("a trava ficou presa", l, err)
	}
	if s := estadoDoSave(t, a); s != SaveConflict {
		t.Fatal(s)
	}
	b.Now = 3000
	if r, err := b.BeforeLaunch(false); err != nil || r.Status != Ready || engineGet(t, b) != "progresso de B" {
		t.Fatal(r, err)
	}
	if err := ReleaseLock(b.GameDir, "B"); err != nil {
		t.Fatal(err)
	}
	a.Now = 3100
	if r, err := a.BeforeLaunch(false); err != nil || r.Status != SyncConflict {
		t.Fatal(r, err)
	}
}

func TestFecharJogoDaLojaGuardaACopiaMesmoComOutraVersao(t *testing.T) {
	a, _ := doisPCs(t)
	if created, err := a.afterExit(nil, noSleep, true); err != nil || !created {
		t.Fatal(created, err)
	}
}

func TestAbrirSemOSaveNaoViraConflitoAoFechar(t *testing.T) {
	a, b := doisPCs(t)
	if err := os.RemoveAll(a.Roots[0].Path); err != nil {
		t.Fatal(err)
	}
	if s := estadoDoSave(t, a); s != SaveMissing {
		t.Fatal(s)
	}
	if err := a.Resolve(UseLocal); err != nil {
		t.Fatal(err)
	}
	enginePut(t, a, "do zero")
	if created, err := a.afterExit(nil, noSleep, false); err != nil || !created {
		t.Fatal(created, err)
	}
	if ids, err := ListSnapshots(b.GameDir); err != nil || len(ids) != 3 {
		t.Fatal(ids, err)
	}
}

func TestEstadoDoSave(t *testing.T) {
	dir := t.TempDir()
	a, b := enginePC(dir, "A", 1000), enginePC(dir, "B", 2000)
	if s := estadoDoSave(t, a); s != SaveNone {
		t.Fatal(s)
	}
	enginePut(t, a, "v1")
	if s := estadoDoSave(t, a); s != SaveToSend {
		t.Fatal(s)
	}
	jogarEFechar(t, a, "v1")
	if s := estadoDoSave(t, a); s != SaveSynced {
		t.Fatal(s)
	}
	if s := estadoDoSave(t, b); s != SaveToGet {
		t.Fatal(s)
	}
}

func TestEnvioSemPedidoExigeOsArquivosDaVersaoAtual(t *testing.T) {
	dir := t.TempDir()
	a := enginePC(dir, "A", 1000)
	pode := func() bool {
		t.Helper()
		local, err := ScanRoots(a.Roots)
		if err != nil {
			t.Fatal(err)
		}
		ok, err := a.CanSendUnattended(local)
		if err != nil {
			t.Fatal(err)
		}
		return ok
	}
	enginePut(t, a, "v1")
	if pode() {
		t.Fatal("enviaria um jogo que nunca sincronizou")
	}
	jogarEFechar(t, a, "v1")
	enginePut(t, a, "v2")
	if !pode() {
		t.Fatal("recusou um save só alterado")
	}
	// A desinstalação apagou o save e deixou outro arquivo.
	if err := os.Rename(filepath.Join(a.Roots[0].Path, "s.sav"), filepath.Join(a.Roots[0].Path, "config.ini")); err != nil {
		t.Fatal(err)
	}
	if pode() {
		t.Fatal("enviaria um save incompleto")
	}
}

func TestPrimeiroBackupIgnoraTravaAntigaDestePC(t *testing.T) {
	a := enginePC(t.TempDir(), "A", 1000)
	enginePut(t, a, "v1")
	if err := AcquireLock(a.GameDir, "A", 1000); err != nil {
		t.Fatal(err)
	}
	a.Now = 1000 + FreshSeconds
	if r, err := a.FirstBackup(); err != nil || r.Status != FirstBackupCreated {
		t.Fatal(r, err)
	}
}
