package core

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func jogarEFechar(t *testing.T, e Engine, valor string) {
	t.Helper()
	if _, err := e.BeforeLaunch(false); err != nil {
		t.Fatal(err)
	}
	enginePut(t, e, valor)
	if _, err := e.afterExit(nil, noSleep, false); err != nil {
		t.Fatal(err)
	}
}

func TestEngineOutraPastaDaNuvemNaoUsaABaseAntiga(t *testing.T) {
	dir := t.TempDir()
	a := enginePC(dir, "A", 1000)
	jogarEFechar(t, a, "v1")

	// Pasta nova e vazia: o save sobe, em vez de falhar por não haver o que restaurar.
	vazia := a
	vazia.GameDir, vazia.Now = filepath.Join(dir, "nova"), 2000
	if r, err := vazia.BeforeLaunch(false); err != nil || r.Status != UploadedLocal {
		t.Fatal(r, err)
	}

	// Pasta com o save de outro PC: pergunta, em vez de trocar o save sem avisar.
	c := enginePC(dir, "C", 1500)
	c.GameDir = filepath.Join(dir, "de-outro-pc")
	jogarEFechar(t, c, "outro")
	a.GameDir, a.Now = c.GameDir, 3000
	if r, err := a.BeforeLaunch(false); err != nil || r.Status != SyncConflict || engineGet(t, a) != "v1" {
		t.Fatal(r, err)
	}
}

func TestEngineSaveQueSumiuPerguntaAntesDeAbrir(t *testing.T) {
	dir := t.TempDir()
	a := enginePC(dir, "A", 1000)
	jogarEFechar(t, a, "progresso")
	if err := os.RemoveAll(a.Roots[0].Path); err != nil {
		t.Fatal(err)
	}
	a.Now = 2000
	r, err := a.BeforeLaunch(false)
	if err != nil || r.Status != SyncConflict || r.Local.Files != 0 || r.Cloud.Files != 1 {
		t.Fatal(r, err)
	}
	if err := a.Resolve(UseCloud); err != nil || engineGet(t, a) != "progresso" {
		t.Fatal(err)
	}
}

func TestEngineCopiaDeConflitoDaNuvemPergunta(t *testing.T) {
	dir := t.TempDir()
	a, b := enginePC(dir, "A", 1000), enginePC(dir, "B", 1100)
	jogarEFechar(t, a, "comum")
	if _, err := b.BeforeLaunch(false); err != nil {
		t.Fatal(err)
	}
	if err := ReleaseLock(b.GameDir, "B"); err != nil {
		t.Fatal(err)
	}
	// Os dois jogam sem se ver. O serviço mantém o head de B e guarda o de A como cópia.
	a.Now = 2000
	jogarEFechar(t, a, "progresso de A")
	headA, err := os.ReadFile(filepath.Join(a.GameDir, "head.json"))
	if err != nil {
		t.Fatal(err)
	}
	b.Now = 2100
	enginePut(t, b, "progresso de B")
	if err := b.Resolve(UseLocal); err != nil {
		t.Fatal(err)
	}
	if err := ReleaseLock(b.GameDir, "B"); err != nil {
		t.Fatal(err)
	}
	copia := filepath.Join(a.GameDir, "head-A.json")
	if err := os.WriteFile(copia, headA, 0644); err != nil {
		t.Fatal(err)
	}
	// A limpeza não pode apagar a versão que a cópia aponta.
	if _, err := PruneSnapshots(a.GameDir, 1); err != nil {
		t.Fatal(err)
	}
	a.Now = 3000
	r, err := a.BeforeLaunch(false)
	if err != nil || r.Status != SyncConflict || engineGet(t, a) != "progresso de A" {
		t.Fatal(r, err)
	}
	if ids, err := ListSnapshots(a.GameDir); err != nil || len(ids) != 2 {
		t.Fatal(ids, err)
	}
	if err := a.Resolve(UseLocal); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(copia); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a cópia resolvida continua na pasta:", err)
	}
	a.Now = 4000
	if r, err := a.BeforeLaunch(false); err != nil || r.Status != Ready {
		t.Fatal(r, err)
	}
}

func TestEngineArquivosDeControleIlegiveisNaoTravamOJogo(t *testing.T) {
	dir := t.TempDir()
	a := enginePC(dir, "A", 1000)
	jogarEFechar(t, a, "v1")
	if err := os.WriteFile(filepath.Join(a.GameDir, "lock.json"), []byte{0, 0, 0}, 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(a.StateDir, "base.json"), []byte("{"), 0644); err != nil {
		t.Fatal(err)
	}
	a.Now = 2000
	if r, err := a.BeforeLaunch(false); err != nil || r.Status != Ready {
		t.Fatal(r, err)
	}
	if created, err := a.afterExit(nil, noSleep, false); err != nil || created {
		t.Fatal(created, err)
	}
}

func TestRestaurarPreservaADataDosArquivos(t *testing.T) {
	dir := t.TempDir()
	a := enginePC(dir, "A", 1000)
	enginePut(t, a, "v1")
	data := time.Date(2020, 1, 2, 3, 4, 6, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(a.Roots[0].Path, "s.sav"), data, data); err != nil {
		t.Fatal(err)
	}
	if _, err := a.BeforeLaunch(false); err != nil {
		t.Fatal(err)
	}
	b := enginePC(dir, "B", 2000)
	if _, err := b.BeforeLaunch(true); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(filepath.Join(b.Roots[0].Path, "s.sav"))
	if err != nil || !info.ModTime().Equal(data) {
		t.Fatal(info.ModTime(), err)
	}
}

func TestJournalAceitaNomesInvalidosComoArquivo(t *testing.T) {
	for _, nome := range []string{"Jogo: Parte 2", "Quem?", "A/B"} {
		dir := t.TempDir()
		if err := JournalBegin(dir, nome, "abrir", 1); err != nil {
			t.Fatal(nome, err)
		}
		if p, err := JournalPending(dir); err != nil || len(p) != 1 || p[0].Game != nome {
			t.Fatal(nome, p, err)
		}
		if err := JournalEnd(dir, nome); err != nil {
			t.Fatal(nome, err)
		}
		if itens, _ := os.ReadDir(dir); len(itens) != 0 {
			t.Fatal(nome, "sobrou arquivo do diário")
		}
	}
}

func TestReservaDoJogoEntreProcessos(t *testing.T) {
	dir := t.TempDir()
	soltar, err := GuardGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := GuardGame(dir); !errors.Is(err, ErrGameBusy) {
		t.Fatal("segunda reserva aceita:", err)
	}
	soltar()
	soltar, err = GuardGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	soltar()
}
