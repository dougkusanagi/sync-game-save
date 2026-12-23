package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestScanSeguePastaSimbolicaESinalizaCiclo(t *testing.T) {
	dir := t.TempDir()
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "slot"), []byte("save"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, "link")); err != nil {
		t.Skipf("não foi possível criar link simbólico: %v", err)
	}
	idx, err := Scan(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := idx.Files["link/slot"]; !ok {
		t.Fatal(idx)
	}
	if err := os.Symlink(dir, filepath.Join(outside, "ciclo")); err != nil {
		t.Fatal(err)
	}
	if _, err := Scan(dir); err == nil {
		t.Fatal("ciclo aceito")
	}
}

func TestSaveDeArquivoIndividualSincronizaERestaura(t *testing.T) {
	dir := t.TempDir()
	pcA := filepath.Join(dir, "A", "AppData", "Jogo")
	pcB := filepath.Join(dir, "B", "AppData", "Jogo")
	if err := os.MkdirAll(pcA, 0755); err != nil {
		t.Fatal(err)
	}
	saveA := filepath.Join(pcA, "progresso.sav")
	outroA := filepath.Join(pcA, "config.ini")
	if err := os.WriteFile(saveA, []byte("v1"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(outroA, []byte("nao-entra"), 0644); err != nil {
		t.Fatal(err)
	}
	a := Engine{
		GameDir:  filepath.Join(dir, "cloud"),
		Roots:    []Root{{Label: "<winAppData>/Jogo/progresso.sav", Path: saveA}},
		StateDir: filepath.Join(dir, "A", "state"),
		Device:   "A",
		Now:      1000,
	}
	res, err := a.BeforeLaunch(false)
	if err != nil || res.Status != UploadedLocal {
		t.Fatal(res, err)
	}
	idx, err := ScanRoots(a.Roots)
	if err != nil || len(idx.Files) != 1 {
		t.Fatal(idx, err)
	}
	if _, ok := idx.Files["winAppData/Jogo/progresso.sav"]; !ok {
		t.Fatal("chave inesperada:", idx.Files)
	}
	if _, err := a.afterExit(nil, noSleep, false); err != nil {
		t.Fatal(err)
	}
	saveB := filepath.Join(pcB, "progresso.sav")
	b := Engine{
		GameDir:  filepath.Join(dir, "cloud"),
		Roots:    []Root{{Label: "<winAppData>/Jogo/progresso.sav", Path: saveB}},
		StateDir: filepath.Join(dir, "B", "state"),
		Device:   "B",
		Now:      2000,
	}
	res, err = b.BeforeLaunch(false)
	if err != nil || res.Status != RestoredFromCloud {
		t.Fatal(res, err)
	}
	got, err := os.ReadFile(saveB)
	if err != nil || string(got) != "v1" {
		t.Fatal(string(got), err)
	}
}
