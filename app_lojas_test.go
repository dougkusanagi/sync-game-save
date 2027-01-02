package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sync-game-save/internal/catalog"
	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

func escrever(t *testing.T, p, texto string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(texto), 0644); err != nil {
		t.Fatal(err)
	}
}

// steamDeTeste cria uma Steam com o jogo 10 instalado e a conta 1 em uso.
func steamDeTeste(t *testing.T) (raiz, pasta string) {
	t.Helper()
	raiz = t.TempDir()
	t.Setenv("SGS_STEAM_DIR", raiz)
	t.Setenv("SGS_EPIC_DIR", filepath.Join(t.TempDir(), "nada"))
	escrever(t, filepath.Join(raiz, "steamapps", "libraryfolders.vdf"), `"libraryfolders" { }`)
	escrever(t, filepath.Join(raiz, "steamapps", "appmanifest_10.acf"), `"AppState" { "appid" "10" "name" "Jogo da Steam" "StateFlags" "4" "installdir" "JogoSteam" }`)
	escrever(t, filepath.Join(raiz, "config", "loginusers.vdf"), "\"users\"\n{\n\t\"76561197960265729\"\n\t{\n\t\t\"MostRecent\"\t\t\"1\"\n\t}\n}\n")
	pasta = filepath.Join(raiz, "steamapps", "common", "JogoSteam")
	escrever(t, filepath.Join(pasta, "leia.txt"), "x")
	return raiz, pasta
}

func montarCatalogo(t *testing.T, dados, cloud string) {
	t.Helper()
	escrever(t, filepath.Join(dados, "manifest.yaml"), "\"Jogo no Catalogo\":\n  files:\n    \"<base>/saves\":\n      tags: [save]\n    \"<winAppData>/SoNaEpic\":\n      tags: [save]\n      when:\n        - store: epic\n  installDir:\n    JogoSteam: {}\n  steam:\n    id: 10\n"+cloud)
	if _, err := catalog.Build(filepath.Join(dados, "manifest.yaml"), filepath.Join(dados, "catalog.db")); err != nil {
		t.Fatal(err)
	}
}

func TestJogosDasLojasDecideQuemCuidaDoSave(t *testing.T) {
	raiz, pasta := steamDeTeste(t)
	escrever(t, filepath.Join(pasta, "saves", "a.sav"), "save")
	escrever(t, filepath.Join(pasta, "jogo.exe"), "exe")
	um := func(dados string) JogoDaLoja {
		t.Helper()
		t.Setenv("SGS_DATA_DIR", dados)
		r, err := (App{}).JogosDasLojas()
		if err != nil || len(r.Jogos) != 1 || !r.Lojas[0].Encontrada || r.Lojas[1].Encontrada {
			t.Fatalf("%+v %v", r, err)
		}
		return r.Jogos[0]
	}

	com := t.TempDir()
	montarCatalogo(t, com, "  cloud:\n    steam: true\n")
	j := um(com)
	if j.Nuvem != "sim" || j.Loja.Cloud != library.CloudStore || j.Reconhecimento.Name != "Jogo da Steam" || j.JaNaBiblioteca != nil {
		t.Fatalf("%+v", j)
	}
	if c := j.Reconhecimento.SaveCandidates; len(c) != 1 || c[0].Logical != "<base>/saves" || !c[0].Selected {
		t.Fatalf("a regra de outra loja entrou na lista: %+v", c)
	}

	sem := t.TempDir()
	montarCatalogo(t, sem, "")
	if j := um(sem); j.Nuvem != "nao" || j.Loja.Cloud != library.CloudApp {
		t.Fatalf("%+v", j)
	}
	// O registro da própria Steam vale mais que o catálogo.
	escrever(t, filepath.Join(raiz, "userdata", "1", "10", "remotecache.vdf"), `"10" { "s.dat" { "size" "1" } }`)
	if j := um(sem); j.Nuvem != "sim" || j.Loja.Cloud != library.CloudStore {
		t.Fatalf("%+v", j)
	}
	os.RemoveAll(filepath.Join(raiz, "userdata"))
	// Sem catálogo não dá para saber: a loja fica com o save.
	if j := um(t.TempDir()); j.Nuvem != "desconhecida" || j.Loja.Cloud != library.CloudStore {
		t.Fatalf("%+v", j)
	}
}

func TestCatalogoAntigoERemontadoComANuvem(t *testing.T) {
	steamDeTeste(t)
	dados := t.TempDir()
	t.Setenv("SGS_DATA_DIR", dados)
	montarCatalogo(t, dados, "  cloud:\n    steam: true\n")
	antigo, err := os.ReadFile(filepath.Join("internal", "testdata", "rust", "catalog.db"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dados, "catalog.db"), antigo, 0644); err != nil {
		t.Fatal(err)
	}
	r, err := (App{}).JogosDasLojas()
	if err != nil || len(r.Jogos) != 1 || r.Jogos[0].Nuvem != "sim" {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestJogoAdicionadoAMaoPodeSerLigadoALoja(t *testing.T) {
	_, pasta := steamDeTeste(t)
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	app := App{}
	id, err := app.AdicionarJogo(library.NewGame{Name: "Antigo", Exe: filepath.Join(pasta, "Bin", "jogo.exe"), SavePaths: []string{pasta}})
	if err != nil {
		t.Fatal(err)
	}
	r, err := app.JogosDasLojas()
	if err != nil || r.Jogos[0].JaNaBiblioteca == nil || *r.Jogos[0].JaNaBiblioteca != id || r.Jogos[0].Vinculado {
		t.Fatalf("%+v %v", r.Jogos, err)
	}
	if err := app.VincularLoja(id, r.Jogos[0].Loja); err != nil {
		t.Fatal(err)
	}
	if r, _ = app.JogosDasLojas(); !r.Jogos[0].Vinculado {
		t.Fatal("o jogo não ficou ligado à loja")
	}
	// Editar sem mandar a loja (versões antigas da tela) não desfaz a ligação; remover, sim.
	if err := app.EditarJogo(id, library.NewGame{Name: "Novo", Exe: "x", SavePaths: []string{pasta}}); err != nil {
		t.Fatal(err)
	}
	if l, _ := app.ListarJogos(); l[0].Store == nil || l[0].Store.ID != "10" {
		t.Fatalf("%+v", l)
	}
	if err := app.RemoverJogo(id); err != nil {
		t.Fatal(err)
	}
	if novo, _ := app.AdicionarJogo(library.NewGame{Name: "Outro", Exe: "y"}); novo != 0 {
		if l, _ := app.ListarJogos(); l[0].Store != nil {
			t.Fatal("o jogo novo herdou a loja do removido")
		}
	}
	for _, ruim := range []library.Store{{Name: "steam", ID: "10&calc", Cloud: "loja"}, {Name: "steam", ID: "10", Cloud: ""}, {Name: "gog", ID: "10", Cloud: "app"}, {Name: "epic", ID: "A", Launch: "a:b?x", Cloud: "app"}} {
		if err := app.VincularLoja(1, ruim); err == nil {
			t.Fatal("aceitou", ruim)
		}
	}
}

func TestPastaDentroDeOutraNaoEntraDuasVezes(t *testing.T) {
	base := t.TempDir()
	l := []catalog.SaveCandidate{{Resolved: filepath.Join(base, "a", "b"), Selected: true}, {Resolved: filepath.Join(base, "a"), Selected: true}, {Resolved: filepath.Join(base, "ab"), Selected: true}}
	semRepetidos(l)
	if l[0].Selected || !l[1].Selected || !l[2].Selected {
		t.Fatalf("%+v", l)
	}
}

func TestEnderecosDasLojas(t *testing.T) {
	if e := enderecoDaLoja(library.Store{Name: "steam", ID: "10"}); e != "steam://rungameid/10" {
		t.Fatal(e)
	}
	if e := enderecoDaLoja(library.Store{Name: "epic", ID: "A", Launch: "ns:item:A"}); e != "com.epicgames.launcher://apps/ns%3Aitem%3AA?action=launch&silent=true" {
		t.Fatal(e)
	}
}

// cenarioLoja cria um jogo da Steam cujo save é da nuvem indicada; abrir pela loja roda o jogo de teste.
func cenarioLoja(t *testing.T, nuvem, save string) *cenarioJogo {
	t.Helper()
	c := novoCenario(t, save)
	_, pasta := steamDeTeste(t)
	lib, _ := abrirBiblioteca()
	g, _ := lib.Get(c.id)
	lib.Close()
	bin, _ := os.ReadFile(g.Exe)
	exe := filepath.Join(pasta, "jogo"+filepath.Ext(g.Exe))
	if err := os.WriteFile(exe, bin, 0755); err != nil {
		t.Fatal(err)
	}
	// Sem install_dir de propósito: a pasta vem da Steam.
	if err := (App{}).EditarJogo(c.id, library.NewGame{Name: "Jogo", Exe: exe, SavePaths: []string{c.save}, Store: &library.Store{Name: "steam", ID: "10", Cloud: nuvem}}); err != nil {
		t.Fatal(err)
	}
	original, prazo := abrirEndereco, prazoDaLoja
	t.Cleanup(func() { abrirEndereco, prazoDaLoja = original, prazo })
	abrirEndereco = func(endereco string) error {
		if endereco != "steam://rungameid/10" {
			t.Error(endereco)
		}
		cmd := exec.Command(exe)
		cmd.Env = append(os.Environ(), "SGS_PLAY_WAIT=1")
		err := cmd.Start()
		go func() { _ = cmd.Wait() }()
		return err
	}
	return c
}

func (c *cenarioJogo) outroPC(t *testing.T, texto string) core.Engine {
	t.Helper()
	save := filepath.Join(t.TempDir(), "save")
	escrever(t, filepath.Join(save, "slot.sav"), texto)
	e := core.Engine{GameDir: filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo"), Roots: []core.Root{{Label: c.save, Path: save}}, StateDir: t.TempDir(), Device: "PC-QUARTO", Now: agora() - 100}
	if r, err := e.FirstBackup(); err != nil || r.Status != core.FirstBackupCreated {
		t.Fatal(r, err)
	}
	return e
}

func TestNuvemDaLojaNuncaTemOSaveTrocadoPeloApp(t *testing.T) {
	c := cenarioLoja(t, library.CloudStore, "progresso daqui")
	c.outroPC(t, "versão do outro PC")
	visto := ""
	abrir := abrirEndereco
	abrirEndereco = func(e string) error {
		b, _ := os.ReadFile(filepath.Join(c.save, "slot.sav"))
		visto = string(b)
		return abrir(e)
	}
	r, err := c.jogar(OpcoesJogar{})
	if err != nil || r.Kind != "finished" || !*r.Synced {
		t.Fatalf("não deveria perguntar nem falhar: %+v %v", r, err)
	}
	if visto != "progresso daqui" {
		t.Fatal("o app trocou o save antes de a loja abrir o jogo:", visto)
	}
	if strings.Join(c.estados, ",") != "sincronizando,abrindo,jogando,salvando" {
		t.Fatal(c.estados)
	}
	versoes, _ := (App{}).Versoes(c.id)
	if len(versoes) != 2 {
		t.Fatal("a versão do outro PC e a desta partida deveriam estar guardadas", versoes)
	}
	if b, _ := os.ReadFile(filepath.Join(c.save, "slot.sav")); string(b) != "progresso do jogo" {
		t.Fatal(string(b))
	}
}

func TestJogoDaLojaSemNuvemContinuaSincronizando(t *testing.T) {
	c := cenarioLoja(t, library.CloudApp, "")
	os.RemoveAll(c.save)
	c.outroPC(t, "versão do outro PC")
	escolha := "nuvem"
	visto := ""
	abrir := abrirEndereco
	abrirEndereco = func(e string) error {
		b, _ := os.ReadFile(filepath.Join(c.save, "slot.sav"))
		visto = string(b)
		return abrir(e)
	}
	r, err := c.jogar(OpcoesJogar{Conflito: &escolha})
	if err != nil || r.Kind != "finished" || visto != "versão do outro PC" {
		t.Fatalf("%+v %v save ao abrir: %q", r, err, visto)
	}
}

func TestLojaQueNaoAbreSoltaATravaEExplica(t *testing.T) {
	c := cenarioLoja(t, library.CloudStore, "save")
	prazoDaLoja = 300 * time.Millisecond
	abrirEndereco = func(string) error { return nil }
	_, err := c.jogar(OpcoesJogar{})
	var naoAbriu *core.StartError
	if !errors.As(err, &naoAbriu) || !strings.Contains(err.Error(), "não abriu pela Steam") || strings.Contains(err.Error(), "%!") {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo", "lock.json")); !os.IsNotExist(err) {
		t.Fatal("a trava ficou para trás", err)
	}
	if l, _ := (App{}).ListarJogos(); l[0].LastPlayedAt != nil {
		t.Fatal("contou como jogado sem abrir")
	}
}

func TestEnvioManualNaNuvemDaLojaNaoPedeEscolha(t *testing.T) {
	c := cenarioLoja(t, library.CloudStore, "daqui")
	c.outroPC(t, "de lá")
	if r, err := primeiroBackup(c.dados, c.id); err != nil || r.Kind != "store_decides" {
		t.Fatal(r, err)
	}
}

func TestJogoDaLojaSemSaveConhecidoAbreMesmoAssim(t *testing.T) {
	c := cenarioLoja(t, library.CloudStore, "save")
	lib, _ := abrirBiblioteca()
	g, _ := lib.Get(c.id)
	lib.UpdateGame(c.id, library.NewGame{Name: g.Name, Exe: g.Exe})
	lib.Close()
	r, err := c.jogar(OpcoesJogar{})
	if err != nil || r.Kind != "finished" || !*r.Synced || !strings.Contains(*r.Notice, "nuvem da Steam") {
		t.Fatalf("%+v %v", r, err)
	}
}

// Lê a Steam e a Epic deste PC, sem gravar nelas. Rode com SGS_LOJAS_REAIS=<cópia da pasta de dados>.
func TestLojasReaisSoLeitura(t *testing.T) {
	dados := os.Getenv("SGS_LOJAS_REAIS")
	if dados == "" {
		t.Skip("defina SGS_LOJAS_REAIS para usar")
	}
	t.Setenv("SGS_DATA_DIR", dados)
	inicio := time.Now()
	r, err := (App{}).JogosDasLojas()
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%d jogos em %v; lojas: %+v; catálogo: %t", len(r.Jogos), time.Since(inicio), r.Lojas, r.Catalogo)
	for _, j := range r.Jogos {
		saves := []string{}
		for _, c := range j.Reconhecimento.SaveCandidates {
			if c.Selected {
				saves = append(saves, c.Logical)
			}
		}
		t.Logf("%-45.45s nuvem=%-12s exe=%-5t reg=%-5t bib=%-5t %v", j.Reconhecimento.Name, j.Nuvem, j.Reconhecimento.Exe != nil, j.Reconhecimento.HasRegistry, j.JaNaBiblioteca != nil, saves)
	}
}

func TestEpicNovaEAntigaJuntasSemRepetir(t *testing.T) {
	steamDeTeste(t)
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	nova, antiga, pasta := t.TempDir(), t.TempDir(), filepath.ToSlash(t.TempDir())
	t.Setenv("SGS_EPIC_NOVA_DIR", nova)
	t.Setenv("SGS_EPIC_DIR", antiga)
	escrever(t, filepath.Join(antiga, "a.item"), `{"DisplayName":"Nome antigo","InstallLocation":"`+pasta+`","AppName":"Salt"}`)
	escrever(t, filepath.Join(antiga, "b.item"), `{"DisplayName":"So na antiga","InstallLocation":"`+pasta+`","AppName":"Outro"}`)
	escrever(t, filepath.Join(nova, "installations.jsonl"), `{"installationId":"1","complete":true,"dir":"`+pasta+`","namespace":"ns","itemId":"i","artifactId":"Salt"}
{"installationId":"2","complete":true,"dir":"`+pasta+`","namespace":"ns","itemId":"k","artifactId":"Min"}`)
	escrever(t, filepath.Join(nova, "cache", "prod", "catalog-cache.json"), `{"items":{"i":{"item":{"title":"Celeste","customAttributes":{"CloudSaveFolder":{"value":"x"}}}},"k":{"item":{"title":"Hades","customAttributes":{"FolderName":{"value":"Hades"}}}}}}`)
	r, err := (App{}).JogosDasLojas()
	if err != nil || !r.Lojas[1].Encontrada {
		t.Fatalf("%+v %v", r, err)
	}
	nomes := map[string]string{}
	for _, j := range r.Jogos {
		if j.Loja.Name == "epic" {
			nomes[j.Reconhecimento.Name] = j.Nuvem
		}
	}
	if len(nomes) != 3 || nomes["Hades"] != "nao" || nomes["Celeste"] != "sim" || nomes["So na antiga"] != "desconhecida" {
		t.Fatal(nomes)
	}
}

func TestLojasSemVinculoSugereSoOQueFaltaLigar(t *testing.T) {
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	_, pasta := steamDeTeste(t)
	id, err := (App{}).AdicionarJogo(library.NewGame{Name: "Jogo à mão", Exe: filepath.Join(pasta, "jogo.exe")})
	if err != nil {
		t.Fatal(err)
	}
	l, err := (App{}).LojasSemVinculo()
	if err != nil || len(l) != 1 || l[0] != (LojaSemVinculo{id, "steam", "10"}) {
		t.Fatal(l, err)
	}
	if err := (App{}).VincularLoja(id, library.Store{Name: "steam", ID: "10", Cloud: "loja"}); err != nil {
		t.Fatal(err)
	}
	if l, err := (App{}).LojasSemVinculo(); err != nil || len(l) != 0 {
		t.Fatal("o jogo já está ligado", l, err)
	}
}
