package main

import (
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sync-game-save/internal/library"
)

// fichaDeTeste responde no lugar da loja da Steam.
func fichaDeTeste(t *testing.T, corpo string) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte(corpo)) }))
	antes := enderecoFichaSteam
	limpar := func() {
		fichas.Lock()
		clear(fichas.lidas)
		fichas.Unlock()
	}
	limpar()
	enderecoFichaSteam = srv.URL
	t.Cleanup(func() { srv.Close(); enderecoFichaSteam = antes; limpar() })
}

func pastasDeTeste(t *testing.T) (local string) {
	t.Helper()
	home := t.TempDir()
	local = filepath.Join(home, "AppData", "Local")
	t.Setenv("USERPROFILE", home)
	t.Setenv("LOCALAPPDATA", local)
	t.Setenv("APPDATA", filepath.Join(home, "AppData", "Roaming"))
	return local
}

// semSave tira a pasta de save do jogo do cenário e diz onde ele vai gravar.
func (c *cenarioJogo) semSave(t *testing.T, nome, onde string) library.Game {
	t.Helper()
	if err := os.MkdirAll(onde, 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("SGS_PLAY_HELPER", filepath.Join(onde, "slot.sav"))
	lib, _ := abrirBiblioteca()
	defer lib.Close()
	g, _ := lib.Get(c.id)
	if err := lib.UpdateGame(c.id, library.NewGame{Name: nome, Exe: g.Exe}); err != nil {
		t.Fatal(err)
	}
	g, _ = lib.Get(c.id)
	return g
}

func TestJogoSemCatalogoGanhaCopiaNaPrimeiraPartidaEVoltaDepoisDePerdido(t *testing.T) {
	c := cenarioLoja(t, library.CloudApp, "")
	save := filepath.Join(pastasDeTeste(t), "REDO_")
	g := c.semSave(t, "REDO!", save)
	r, err := c.jogar(OpcoesJogar{})
	if err != nil || !*r.Synced || !strings.Contains(*r.Notice, "guardei a primeira cópia") {
		t.Fatalf("%+v %v", r, err)
	}
	lib, _ := abrirBiblioteca()
	g, _ = lib.Get(c.id)
	lib.Close()
	if len(g.SavePaths) != 1 || g.SavePaths[0] != "<winLocalAppData>/REDO_" || g.LastSyncAt == nil {
		t.Fatalf("%+v", g)
	}

	// PC formatado: biblioteca nova, jogo reinstalado e nenhum save. O data.win basta para restaurar.
	os.RemoveAll(save)
	data := make([]byte, 80)
	copy(data, "FORM")
	copy(data[8:], "GEN8")
	binary.LittleEndian.PutUint32(data[56:], 84)
	data = append(binary.LittleEndian.AppendUint32(data, 5), "REDO!"...)
	escrever(t, filepath.Join(filepath.Dir(g.Exe), "data.win"), string(data))
	os.RemoveAll(filepath.Join(c.dados, "state"))
	lib, _ = abrirBiblioteca()
	lib.RemoveGame(c.id)
	c.id, err = lib.AddGame(library.NewGame{Name: "REDO!", Exe: g.Exe, Store: g.Store}, 1)
	lib.Close()
	if err != nil {
		t.Fatal(err)
	}
	visto := ""
	abrir := abrirEndereco
	abrirEndereco = func(e string) error {
		b, _ := os.ReadFile(filepath.Join(save, "slot.sav"))
		visto = string(b)
		return abrir(e)
	}
	r, err = c.jogar(OpcoesJogar{})
	if err == nil && r.Kind == "conflict" {
		escolha := "nuvem"
		r, err = c.jogar(OpcoesJogar{Conflito: &escolha})
	}
	if err != nil || r.Kind != "finished" || visto != "progresso do jogo" {
		t.Fatalf("%+v %v save ao abrir: %q", r, err, visto)
	}
}

func TestPastaDeOutroProgramaNaoViraSave(t *testing.T) {
	c := cenarioLoja(t, library.CloudApp, "")
	local := pastasDeTeste(t)
	c.semSave(t, "REDO!", filepath.Join(local, "Navegador"))
	// Tem o nome do jogo, mas nada mudou nesta partida.
	velho := filepath.Join(local, "Estudio", "Redo", "a.sav")
	escrever(t, velho, "x")
	os.Chtimes(velho, time.Unix(1, 0), time.Unix(1, 0))
	r, err := c.jogar(OpcoesJogar{})
	if err != nil || *r.Synced || !strings.Contains(*r.Notice, "Falta indicar") {
		t.Fatalf("%+v %v", r, err)
	}
	if itens, _ := os.ReadDir(c.nuvem); len(itens) != 0 {
		t.Fatal("algo foi enviado", itens)
	}
}

func TestSavesEscolhidosNaoSaoTrocados(t *testing.T) {
	c := novoCenario(t, "x")
	if ok, err := guardarSaves(c.dados, c.id, []string{"<home>/outro"}); ok || err != nil {
		t.Fatal(ok, err)
	}
}

func TestFichaDaSteamCorrigeANuvemQueNaoExiste(t *testing.T) {
	nuvem := func(ficha string) (string, string) {
		c := cenarioLoja(t, library.CloudStore, "x")
		fichaDeTeste(t, `{"response":{"store_items":[`+ficha+`]}}`)
		r, err := (App{}).JogosDasLojas()
		if err != nil || len(r.Jogos) != 1 {
			t.Fatalf("%+v %v", r, err)
		}
		completarBiblioteca(c.dados)
		lib, _ := abrirBiblioteca()
		defer lib.Close()
		g, _ := lib.Get(c.id)
		return r.Jogos[0].Nuvem, g.Store.Cloud
	}
	for _, caso := range [][3]string{
		{`{"id":10,"success":1,"categories":{"feature_categoryids":[62]}}`, "nao", library.CloudApp},
		{`{"id":10,"success":1,"categories":{"feature_categoryids":[62,23]}}`, "sim", library.CloudStore},
		// Fora da loja (demonstração retirada, por exemplo): não dá para saber.
		{`{"id":10,"success":15}`, "desconhecida", library.CloudStore},
	} {
		if n, g := nuvem(caso[0]); n != caso[1] || g != caso[2] {
			t.Fatal(caso, n, g)
		}
	}
}
