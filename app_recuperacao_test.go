package main

import (
	"os"
	"path/filepath"
	"testing"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

func editarNome(t *testing.T, id int64, nome string) error {
	t.Helper()
	lib, err := abrirBiblioteca()
	if err != nil {
		t.Fatal(err)
	}
	g, err := lib.Get(id)
	lib.Close()
	if err != nil {
		t.Fatal(err)
	}
	return App{}.EditarJogo(id, library.NewGame{Name: nome, Exe: g.Exe, InstallDir: g.InstallDir, CatalogID: g.CatalogID, SavePaths: g.SavePaths})
}

func TestRenomearJogoMantemAsVersoesEContinuaSincronizando(t *testing.T) {
	c := novoCenario(t, "primeira")
	if _, err := c.jogar(OpcoesJogar{}); err != nil {
		t.Fatal(err)
	}
	if err := editarNome(t, c.id, "Outro nome?"); err != nil {
		t.Fatal(err)
	}
	if v, err := (App{}).Versoes(c.id); err != nil || len(v) != 2 {
		t.Fatal("versões sumiram ao renomear:", v, err)
	}
	if r, err := c.jogar(OpcoesJogar{}); err != nil || r.Kind != "finished" || !*r.Synced {
		t.Fatal(r, err)
	}
	pastas, _ := os.ReadDir(filepath.Join(c.nuvem, "SyncGameSave", "games"))
	if len(pastas) != 1 || pastas[0].Name() != "Jogo" {
		t.Fatal(pastas)
	}
	// O nome antigo continua sendo a pasta deste jogo: outro jogo não pode usá-la.
	if _, err := (App{}).AdicionarJogo(library.NewGame{Name: "Jogo", Exe: "x.exe"}); err == nil {
		t.Fatal("dois jogos ficariam na mesma pasta")
	}
}

func TestRenomearJogoSemVersoesUsaAPastaDoNomeNovo(t *testing.T) {
	c := novoCenario(t, "primeira")
	if err := os.MkdirAll(filepath.Join(c.nuvem, "SyncGameSave", "games", "Celeste"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := editarNome(t, c.id, "Celeste"); err != nil {
		t.Fatal(err)
	}
	_, eng, err := engineDoId(c.dados, c.id)
	if err != nil || filepath.Base(eng.GameDir) != "Celeste" {
		t.Fatal(eng.GameDir, err)
	}
}

func TestRemoverJogoNaoDeixaEstadoParaOProximo(t *testing.T) {
	c := novoCenario(t, "primeira")
	if r, err := (App{}).PrimeiroBackup(c.id); err != nil || r.Kind != "created" {
		t.Fatal(r, err)
	}
	if err := (App{}).RemoverJogo(c.id); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(c.dados, "state", "1", "base.json")); !os.IsNotExist(err) {
		t.Fatal("a base do jogo removido ficou:", err)
	}
}

func TestJogoQueNaoAbreSoltaATrava(t *testing.T) {
	c := novoCenario(t, "primeira")
	lib, _ := abrirBiblioteca()
	g, _ := lib.Get(c.id)
	lib.Close()
	if err := (App{}).EditarJogo(c.id, library.NewGame{Name: g.Name, Exe: filepath.Join(c.dados, "nao-existe.exe"), SavePaths: g.SavePaths}); err != nil {
		t.Fatal(err)
	}
	if _, err := c.jogar(OpcoesJogar{}); err == nil {
		t.Fatal("abriu um executável que não existe")
	}
	if l, err := core.ReadLock(filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo")); err != nil || l != nil {
		t.Fatal("a trava ficou presa:", l, err)
	}
}

func TestJogarRecusaJogoEmUsoPorOutroProcesso(t *testing.T) {
	c := novoCenario(t, "primeira")
	soltar, err := core.GuardGame(filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo"))
	if err != nil {
		t.Fatal(err)
	}
	defer soltar()
	if _, err := c.jogar(OpcoesJogar{}); err == nil {
		t.Fatal("abriu um jogo em uso pelo comando sgs")
	}
	if r, err := (App{}).PrimeiroBackup(c.id); err != nil || r.Kind != "in_use" {
		t.Fatal(r, err)
	}
}

func TestLimiteDeVersoesSoApagaQuandoEscolhido(t *testing.T) {
	c := novoCenario(t, "primeira")
	pasta := filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo")
	for _, id := range []string{"1_PC", "2_PC", "3_PC", "4_PC", "5_PC", "6_PC", "7_PC", "8_PC", "9_PC", "10_PC", "11_PC"} {
		if _, err := core.CreateSnapshot(pasta, []core.Root{{Label: c.save, Path: c.save}}, id, "PC", nil); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := c.jogar(OpcoesJogar{}); err != nil {
		t.Fatal(err)
	}
	if v, _ := (App{}).Versoes(c.id); len(v) != 12 {
		t.Fatal("o padrão não pode apagar versões:", len(v))
	}
	if err := (App{}).DefinirManterVersoes(3); err == nil {
		t.Fatal("quantidade fora da lista aceita")
	}
	if err := (App{}).DefinirManterVersoes(10); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(c.save, "slot.sav"), []byte("mudou"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := c.jogar(OpcoesJogar{}); err != nil {
		t.Fatal(err)
	}
	if v, _ := (App{}).Versoes(c.id); len(v) != 10 {
		t.Fatal("o limite escolhido não valeu:", len(v))
	}
}
