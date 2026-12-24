package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sync-game-save/internal/library"
)

// pcDeTeste troca a pasta de dados e o nome da máquina, como se o app abrisse em outro computador.
func pcDeTeste(t *testing.T, dados, maquina string) {
	t.Helper()
	t.Setenv("SGS_DATA_DIR", dados)
	t.Setenv("COMPUTERNAME", maquina)
}

func somarTempo(t *testing.T, id, secs int64) {
	t.Helper()
	lib, err := abrirBiblioteca()
	if err != nil {
		t.Fatal(err)
	}
	defer lib.Close()
	if err := lib.AddPlaytime(id, secs, 1); err != nil {
		t.Fatal(err)
	}
}

func tempoNaTela(t *testing.T, esperado int64) {
	t.Helper()
	jogos, err := (App{}).ListarJogos()
	if err != nil || len(jogos) != 1 || jogos[0].PlaytimeSecs != esperado {
		t.Fatal(jogos, err)
	}
}

func TestTempoDeJogoSomaDoisPCsPelaPasta(t *testing.T) {
	nuvem, a, b := t.TempDir(), t.TempDir(), t.TempDir()
	app := App{}
	pcDeTeste(t, a, "PC-A")
	idA, err := app.AdicionarJogo(library.NewGame{Name: "Hades", Exe: "a.exe"})
	if err != nil {
		t.Fatal(err)
	}
	somarTempo(t, idA, 100)
	if _, err := app.DefinirPastaSync(nuvem); err != nil {
		t.Fatal(err)
	}

	pcDeTeste(t, b, "PC-B")
	loja := library.Store{Name: "steam", ID: "1145360", Cloud: library.CloudStore}
	idB, err := app.AdicionarJogo(library.NewGame{Name: "HADES", Exe: "b.exe", Store: &loja})
	if err != nil {
		t.Fatal(err)
	}
	somarTempo(t, idB, 40)
	if c, err := app.DefinirPastaSync(nuvem); err != nil || !c.HasData {
		t.Fatal(c, err)
	}
	tempoNaTela(t, 140)
	if e, err := app.Estado(); err != nil || strings.Join(e.Perfil.PCs, ",") != "PC-B,PC-A" || e.Perfil.Problema != "" {
		t.Fatal(e.Perfil, err)
	}
	if h, err := app.ConquistasHub(); err != nil || h.Jogos != 1 {
		t.Fatal(h, err)
	}

	pcDeTeste(t, a, "PC-A")
	if !sincronizarPerfil(a) {
		t.Fatal("não percebeu os dados do outro PC")
	}
	tempoNaTela(t, 140)
	// O banco em uso nunca vai para a pasta de nuvem.
	filepath.WalkDir(nuvem, func(p string, _ os.DirEntry, _ error) error {
		if strings.Contains(p, ".db") {
			t.Error("banco na nuvem:", p)
		}
		return nil
	})
	// Remover e adicionar de novo mantém o tempo.
	if err := app.RemoverJogo(idA); err != nil {
		t.Fatal(err)
	}
	if _, err := app.AdicionarJogo(library.NewGame{Name: "Hades", Exe: "a.exe"}); err != nil {
		t.Fatal(err)
	}
	tempoNaTela(t, 140)
}

func TestDadosCopiadosParaOutroPCNaoDobramOTempo(t *testing.T) {
	nuvem, a, b := t.TempDir(), t.TempDir(), t.TempDir()
	pcDeTeste(t, a, "PC-A")
	id, err := (App{}).AdicionarJogo(library.NewGame{Name: "Hades", Exe: "a.exe"})
	if err != nil {
		t.Fatal(err)
	}
	somarTempo(t, id, 100)
	if _, err := (App{}).DefinirPastaSync(nuvem); err != nil {
		t.Fatal(err)
	}
	for _, nome := range []string{"library.db", "perfil.db"} {
		bruto, err := os.ReadFile(filepath.Join(a, nome))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(b, nome), bruto, 0644); err != nil {
			t.Fatal(err)
		}
	}
	pcDeTeste(t, b, "PC-B")
	somarTempo(t, id, 5)
	sincronizarPerfil(b)
	tempoNaTela(t, 105)
	pcDeTeste(t, a, "PC-A")
	somarTempo(t, id, 7)
	sincronizarPerfil(a)
	tempoNaTela(t, 112)
}

func TestPerfilComProblemaNaoEscondeABiblioteca(t *testing.T) {
	dados := t.TempDir()
	pcDeTeste(t, dados, "PC-A")
	id, err := (App{}).AdicionarJogo(library.NewGame{Name: "Hades", Exe: "a.exe"})
	if err != nil {
		t.Fatal(err)
	}
	somarTempo(t, id, 100)
	if err := os.Mkdir(filepath.Join(dados, "perfil.db"), 0755); err != nil {
		t.Fatal(err)
	}
	tempoNaTela(t, 100)
}

func TestPastaDeNuvemAusenteNaoECriada(t *testing.T) {
	dados := t.TempDir()
	pcDeTeste(t, dados, "PC-A")
	ausente := filepath.Join(t.TempDir(), "desligada")
	lib, err := abrirBiblioteca()
	if err != nil {
		t.Fatal(err)
	}
	lib.SetSetting("sync_dir", ausente)
	lib.Close()
	sincronizarPerfil(dados)
	if _, err := os.Stat(ausente); !os.IsNotExist(err) {
		t.Fatal("criou a pasta", err)
	}
	if e := estadoPerfil(); !strings.Contains(e.Problema, "não está disponível") {
		t.Fatal(e)
	}
}
