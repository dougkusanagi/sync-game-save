package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sync-game-save/internal/library"
)

func TestInstalacoesInformamTamanhoEData(t *testing.T) {
	_, pasta, steam := steamComConquistas(t)
	solta := t.TempDir()
	escrever(t, filepath.Join(solta, "sub", "dados.bin"), strings.Repeat("x", 1234))
	app := App{}
	avulso, _ := app.AdicionarJogo(library.NewGame{Name: "Avulso", Exe: "x.exe", InstallDir: &solta})
	sumiu := filepath.Join(solta, "nao-existe")
	app.AdicionarJogo(library.NewGame{Name: "Sumiu", Exe: "y.exe", InstallDir: &sumiu})
	app.AdicionarJogo(library.NewGame{Name: "Sem pasta", Exe: "z.exe"})
	r, err := app.Instalacoes()
	if err != nil || len(r) != 2 {
		t.Fatal(r, err)
	}
	porID := map[int64]Instalacao{r[0].ID: r[0], r[1].ID: r[1]}
	// O manifesto de teste não informa o tamanho; o app soma os arquivos.
	if porID[steam].Bytes != 1 || porID[avulso].Bytes != 1234 || porID[avulso].InstaladoEm == 0 {
		t.Fatal(r)
	}
	// Um jogo desinstalado da Steam sai da lista.
	if err := os.RemoveAll(pasta); err != nil {
		t.Fatal(err)
	}
	if r, _ = app.Instalacoes(); len(r) != 1 || r[0].ID != avulso {
		t.Fatal(r)
	}
}

func TestListarJogosTrazOUsoDaSteamSemMexerNoDoApp(t *testing.T) {
	raiz, _, id := steamComConquistas(t)
	escrever(t, filepath.Join(raiz, "userdata", "1", "config", "localconfig.vdf"), `"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "10" { "LastPlayed" "1700000000" "Playtime" "90" } } } } } }`)
	jogos, err := (App{}).ListarJogos()
	if err != nil || len(jogos) != 1 || jogos[0].ID != id {
		t.Fatal(jogos, err)
	}
	j := jogos[0]
	if j.StorePlayedAt == nil || *j.StorePlayedAt != 1700000000 || j.StorePlaySecs != 5400 || j.LastPlayedAt != nil || j.PlaytimeSecs != 0 {
		t.Fatalf("%+v", j)
	}
}
