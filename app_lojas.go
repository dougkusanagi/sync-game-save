package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"sync-game-save/internal/catalog"
	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
	"sync-game-save/internal/lojas"
)

var nomesDasLojas = map[string]string{lojas.Steam: "Steam", lojas.Epic: "Epic Games"}

// prazoDaLoja é quanto o app espera o jogo aparecer: a loja pode atualizá-lo ou sincronizar antes.
var prazoDaLoja = 5 * time.Minute

// abrirEndereco entrega um endereço steam:// ou com.epicgames.launcher:// ao sistema. Os testes trocam.
var abrirEndereco = func(endereco string) error {
	if steam := programaDaSteam(); steam != "" && strings.HasPrefix(endereco, "steam://") {
		// Pelo sistema, uma Steam fechada abriria a janela dela por cima do app. Com -silent, ela vai para a bandeja.
		cmd := exec.Command(steam, "-silent", endereco)
		cmd.Dir = filepath.Dir(steam)
		return iniciar(cmd)
	}
	return abrirPeloSistema(endereco)
}

func abrirPeloSistema(endereco string) error {
	if runtime.GOOS == "windows" {
		return iniciar(exec.Command("rundll32", "url.dll,FileProtocolHandler", endereco))
	}
	return iniciar(exec.Command("xdg-open", endereco))
}

func iniciar(cmd *exec.Cmd) error {
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// programaDaSteam devolve o steam.exe, ou vazio se a Steam não está onde o app procura ou se não é o Windows.
func programaDaSteam() string {
	raiz := raizSteam()
	if runtime.GOOS != "windows" || raiz == "" {
		return ""
	}
	exe := filepath.Join(filepath.FromSlash(raiz), "steam.exe")
	if info, err := os.Stat(exe); err != nil || info.IsDir() {
		return ""
	}
	return exe
}

func enderecoDaLoja(l library.Store) string {
	if l.Name == lojas.Steam {
		return "steam://rungameid/" + l.ID
	}
	return "com.epicgames.launcher://apps/" + strings.ReplaceAll(l.Launch, ":", "%3A") + "?action=launch&silent=true"
}

// conferirLoja recusa identificadores que não vieram de um launcher: eles entram em endereços e caminhos.
func conferirLoja(l *library.Store) error {
	if l == nil {
		return nil
	}
	valida := l.Cloud == library.CloudStore || l.Cloud == library.CloudApp
	switch l.Name {
	case lojas.Steam:
		valida = valida && lojas.AppidValido(l.ID) && l.Launch == ""
	case lojas.Epic:
		valida = valida && lojas.CodigoEpicValido(l.ID) && l.Launch != ""
		for _, parte := range strings.Split(l.Launch, ":") {
			valida = valida && lojas.CodigoEpicValido(parte)
		}
	default:
		valida = false
	}
	if !valida {
		return errors.New("Os dados da loja deste jogo não são válidos. Importe o jogo de novo.")
	}
	return nil
}

// dirsSteam lista onde a Steam pode estar instalada. SGS_STEAM_DIR troca a lista (testes).
func dirsSteam() []string {
	if dir, ok := os.LookupEnv("SGS_STEAM_DIR"); ok {
		return []string{dir}
	}
	var dirs []string
	if dir := steamDoRegistro(); dir != "" {
		dirs = append(dirs, dir)
	}
	for _, key := range []string{"ProgramFiles(x86)", "ProgramFiles"} {
		if v := os.Getenv(key); v != "" {
			dirs = append(dirs, filepath.Join(v, "Steam"))
		}
	}
	home := os.Getenv("HOME")
	if home == "" {
		home = os.Getenv("USERPROFILE")
	}
	if home != "" {
		dirs = append(dirs, filepath.Join(home, ".steam", "steam"), filepath.Join(home, ".local", "share", "Steam"))
	}
	return dirs
}

func raizSteam() string {
	for _, dir := range dirsSteam() {
		if info, err := os.Stat(filepath.Join(dir, "steamapps")); dir != "" && err == nil && info.IsDir() {
			return dir
		}
	}
	return ""
}

// dirEpic é a pasta com um arquivo .item por jogo instalado. SGS_EPIC_DIR troca a pasta (testes).
func dirEpic() string {
	if dir, ok := os.LookupEnv("SGS_EPIC_DIR"); ok {
		return dir
	}
	if dir := epicDoRegistro(); dir != "" {
		return filepath.Join(dir, "Manifests")
	}
	if v := os.Getenv("PROGRAMDATA"); v != "" {
		return filepath.Join(v, "Epic", "EpicGamesLauncher", "Data", "Manifests")
	}
	return ""
}

// dirEpicNova é a pasta de dados do launcher refeito da Epic. SGS_EPIC_NOVA_DIR troca a pasta (testes);
// quem troca só a antiga não lê a instalação real.
func dirEpicNova() string {
	if dir, ok := os.LookupEnv("SGS_EPIC_NOVA_DIR"); ok {
		return dir
	}
	if _, ok := os.LookupEnv("SGS_EPIC_DIR"); ok {
		return ""
	}
	if v := os.Getenv("LOCALAPPDATA"); v != "" {
		return filepath.Join(v, "com.epicgames.eglv2")
	}
	return ""
}

// jogosEpic junta os jogos do launcher novo e do antigo; o novo vale quando os dois têm o mesmo jogo.
func jogosEpic() ([]lojas.Jogo, error) {
	var todos []lojas.Jogo
	vistos := map[string]bool{}
	lidos := 0
	var falha error
	for _, fonte := range []struct {
		dir string
		ler func(string) ([]lojas.Jogo, error)
	}{{dirEpicNova(), lojas.JogosEpicNova}, {dirEpic(), lojas.JogosEpic}} {
		if fonte.dir == "" {
			continue
		}
		lista, err := fonte.ler(fonte.dir)
		if err != nil {
			if !errors.Is(err, os.ErrNotExist) {
				falha = err
			}
			continue
		}
		lidos++
		for _, j := range lista {
			if !vistos[j.ID] {
				vistos[j.ID] = true
				todos = append(todos, j)
			}
		}
	}
	if lidos == 0 && falha == nil {
		falha = os.ErrNotExist
	}
	return todos, falha
}

func contaSteamLocal() (id64, conta string) {
	if id := localSteamID(); id != nil {
		return *id, lojas.ContaSteam(*id)
	}
	return "", ""
}

// envDoJogo reúne os marcadores de caminho de um jogo. Os da Steam trazem a pasta dela, o número do
// jogo e o da conta, porque muitos saves ficam em pastas com esses números.
func envDoJogo(base string, l *library.Store) core.Env {
	env := core.SystemEnv(base)
	if l == nil || l.Name != lojas.Steam {
		return env
	}
	env["storeGameId"] = l.ID
	if raiz := raizSteam(); raiz != "" {
		env["root"] = raiz
	}
	if id64, conta := contaSteamLocal(); conta != "" {
		env["steamId64"], env["steamAccountId"] = id64, conta
	}
	return env
}

// comInstalacaoAtual atualiza a pasta de um jogo de loja: ele pode ter mudado de disco pela loja.
func comInstalacaoAtual(game library.Game) library.Game {
	if game.Store == nil {
		return game
	}
	var atual lojas.Jogo
	achou := false
	if game.Store.Name == lojas.Steam {
		atual, achou = lojas.JogoSteam(raizSteam(), game.Store.ID)
	} else {
		lista, _ := jogosEpic()
		for _, j := range lista {
			if j.ID == game.Store.ID {
				atual, achou = j, true
			}
		}
	}
	if achou {
		game.InstallDir = &atual.Pasta
	}
	return game
}

// jogoAberto diz se o jogo está aberto por este app ou, nos jogos de loja, direto pelo launcher.
func jogoAberto(game library.Game) bool {
	if core.ProcessRunning(game.Exe) {
		return true
	}
	return game.Store != nil && game.InstallDir != nil && core.DirRunning(*game.InstallDir)
}

// abrirPelaLoja abre o jogo pelo launcher e espera ele fechar. emit recebe o andamento até o jogo aparecer.
func abrirPelaLoja(game library.Game, quiet, every time.Duration, beat, comecou func(), fechou func(bool), emit func(string)) (time.Duration, error) {
	loja := nomesDasLojas[game.Store.Name]
	if game.InstallDir == nil {
		return 0, &core.StartError{Prog: game.Exe, Err: errors.New("o jogo não tem pasta de instalação")}
	}
	if info, err := os.Stat(*game.InstallDir); err != nil || !info.IsDir() {
		return 0, fmt.Errorf("O jogo não está instalado neste PC. Instale-o pela %s e tente de novo.%w", loja, silencioso{game.Exe})
	}
	cancelar, fim := esperarLoja(game.ID)
	defer fim()
	emit("abrindo")
	tempo, err := core.RunStoreGame(core.StoreGame{
		Key: game.Exe, Dir: *game.InstallDir, Launch: func() error { return abrirEndereco(enderecoDaLoja(*game.Store)) },
		StartTimeout: prazoDaLoja, Quiet: quiet, Every: every, Tick: beat, Started: comecou, Closed: fechou,
		Waiting: avisarEspera(*game.Store, emit), Cancel: cancelar,
	})
	if errors.Is(err, core.ErrStoreCancelled) {
		return 0, err
	}
	if errors.Is(err, core.ErrStoreTimeout) {
		return 0, fmt.Errorf("O jogo não abriu pela %s em %d minutos. Veja se ela está pedindo login, atualizando o jogo ou mostrando um aviso, e tente de novo. O save não foi alterado.%w", loja, int(prazoDaLoja.Minutes()), silencioso{game.Exe})
	}
	if err != nil {
		return 0, fmt.Errorf("Não consegui acompanhar o jogo pela %s: %w", loja, err)
	}
	return tempo, nil
}

// silencioso marca que o jogo nem abriu (core.StartError) sem mudar o texto mostrado ao usuário.
type silencioso struct{ prog string }

func (silencioso) Error() string { return "" }
func (s silencioso) Unwrap() error {
	return &core.StartError{Prog: s.prog, Err: errors.New("o jogo não abriu")}
}

// JogoDaLoja é um jogo instalado por um launcher, pronto para a tela de importação.
type JogoDaLoja struct {
	Loja           library.Store       `json:"loja"`
	Pasta          string              `json:"pasta"`
	Reconhecimento catalog.Recognition `json:"reconhecimento"`
	// Nuvem diz se a loja guarda o save deste jogo: sim, nao ou desconhecida.
	Nuvem string `json:"nuvem"`
	// JaNaBiblioteca é o jogo da biblioteca que usa a mesma instalação.
	JaNaBiblioteca *int64 `json:"ja_na_biblioteca"`
	Vinculado      bool   `json:"vinculado"`
}

type SituacaoLoja struct {
	Loja       string  `json:"loja"`
	Encontrada bool    `json:"encontrada"`
	Erro       *string `json:"erro"`
}

type JogosDasLojas struct {
	Lojas    []SituacaoLoja `json:"lojas"`
	Jogos    []JogoDaLoja   `json:"jogos"`
	Catalogo bool           `json:"catalogo"`
}

// JogosDasLojas lista os jogos instalados pela Steam e pela Epic neste PC. Só lê; nada é adicionado.
func (App) JogosDasLojas() (JogosDasLojas, error) {
	out := JogosDasLojas{Lojas: []SituacaoLoja{}, Jogos: []JogoDaLoja{}}
	var achados []lojas.Jogo
	ler := func(loja string, fn func() ([]lojas.Jogo, error)) {
		s := SituacaoLoja{Loja: loja}
		lista, err := fn()
		s.Encontrada = !errors.Is(err, os.ErrNotExist)
		if err != nil && s.Encontrada {
			msg := fmt.Sprintf("Não consegui ler os jogos da %s: %v", nomesDasLojas[loja], err)
			s.Erro = &msg
		}
		achados = append(achados, lista...)
		out.Lojas = append(out.Lojas, s)
	}
	raiz := raizSteam()
	ler(lojas.Steam, func() ([]lojas.Jogo, error) {
		if raiz == "" {
			return nil, os.ErrNotExist
		}
		return lojas.JogosSteam(raiz)
	})
	ler(lojas.Epic, jogosEpic)

	garantirNuvemNoCatalogo()
	cat, err := abrirCatalogo()
	if err != nil && !errors.Is(err, errSemCatalogo) {
		return out, err
	}
	if cat != nil {
		defer cat.Close()
		out.Catalogo = true
	}
	lib, err := abrirBiblioteca()
	if err != nil {
		return out, err
	}
	defer lib.Close()
	biblioteca, err := lib.List()
	if err != nil {
		return out, err
	}
	_, conta := contaSteamLocal()
	// O catálogo não conhece todos os jogos: a ficha da loja completa. Um pedido só para todos.
	var ids []uint64
	for _, a := range achados {
		if id, err := strconv.ParseUint(a.ID, 10, 64); err == nil && a.Loja == lojas.Steam {
			ids = append(ids, id)
		}
	}
	naLoja := fichasSteam(ids...)
	for _, a := range achados {
		j, err := prepararJogoDaLoja(cat, a)
		if err != nil {
			return out, err
		}
		if a.Nuvem == "sim" || a.Loja == lojas.Steam && lojas.UsaSteamCloud(raiz, conta, a.ID) {
			j.Nuvem = "sim"
		} else if j.Nuvem == "desconhecida" && a.Nuvem != "" {
			j.Nuvem = a.Nuvem
		}
		if a.Loja == lojas.Steam && j.Nuvem != "sim" {
			id, _ := strconv.ParseUint(a.ID, 10, 64)
			if f, ok := naLoja[id]; ok && f.Nuvem {
				j.Nuvem = "sim"
			} else if ok {
				j.Nuvem = "nao"
			}
		}
		// Na dúvida, a loja cuida do save: assim o app nunca disputa o arquivo com ela.
		j.Loja.Cloud = library.CloudStore
		if j.Nuvem == "nao" {
			j.Loja.Cloud = library.CloudApp
		}
		for _, g := range biblioteca {
			mesmo := g.Store != nil && g.Store.Name == a.Loja && g.Store.ID == a.ID
			if mesmo || g.Store == nil && mesmaInstalacao(g, a.Pasta) {
				id := g.ID
				j.JaNaBiblioteca, j.Vinculado = &id, mesmo
				break
			}
		}
		out.Jogos = append(out.Jogos, j)
	}
	return out, nil
}

func prepararJogoDaLoja(cat *catalog.Catalog, a lojas.Jogo) (JogoDaLoja, error) {
	j := JogoDaLoja{Loja: library.Store{Name: a.Loja, ID: a.ID, Launch: a.Lancamento}, Pasta: a.Pasta, Nuvem: "desconhecida"}
	windows := runtime.GOOS == "windows"
	env := envDoJogo(a.Pasta, &j.Loja)
	var rec *catalog.Recognition
	if cat != nil {
		var appid uint64
		if a.Loja == lojas.Steam {
			appid, _ = strconv.ParseUint(a.ID, 10, 64)
		}
		var err error
		if rec, err = cat.RecognizeStore(a.Pasta, env, windows, a.Loja, appid, a.Nome); err != nil {
			return j, err
		}
		if rec != nil && cat.HasCloudInfo() {
			tem, err := cat.StoreCloud(*rec.CatalogID, a.Loja)
			if err != nil {
				return j, err
			}
			j.Nuvem = "nao"
			if tem {
				j.Nuvem = "sim"
			}
		}
	}
	if rec == nil {
		rec = &catalog.Recognition{Confidence: catalog.ConfidenceNone, Exe: catalog.GuessExe(a.Pasta), SaveCandidates: []catalog.SaveCandidate{}, Alternatives: []catalog.Hit{}}
	}
	rec.Name = a.Nome
	if a.Loja == lojas.Steam && !temSaveEscolhido(rec.SaveCandidates) {
		// Muitos jogos gravam direto na pasta que a Steam envia para a nuvem dela.
		if c := catalog.ExistingCandidate("<root>/userdata/<steamAccountId>/<storeGameId>/remote", env); c != nil {
			rec.SaveCandidates = append([]catalog.SaveCandidate{*c}, rec.SaveCandidates...)
		}
	}
	comSavesDoMotor(rec, a.Pasta, env)
	semRepetidos(rec.SaveCandidates)
	if a.Exe != "" {
		rec.Exe = &a.Exe
	}
	j.Reconhecimento = *rec
	return j, nil
}

// semRepetidos desmarca as pastas que já estão dentro de outra marcada: o save entraria duas vezes.
func semRepetidos(lista []catalog.SaveCandidate) {
	for i := range lista {
		for j, outra := range lista {
			if i == j || !lista[i].Selected || !outra.Selected {
				continue
			}
			rel, err := filepath.Rel(outra.Resolved, lista[i].Resolved)
			if err == nil && rel != "." && filepath.IsLocal(rel) {
				lista[i].Selected = false
			}
		}
	}
}

func temSaveEscolhido(lista []catalog.SaveCandidate) bool {
	for _, c := range lista {
		if c.Selected {
			return true
		}
	}
	return false
}

// mesmaInstalacao compara a pasta ou o executável de um jogo adicionado à mão com a pasta da loja.
func mesmaInstalacao(g library.Game, pasta string) bool {
	dentro := func(p string) bool {
		rel, err := filepath.Rel(strings.ToLower(pasta), strings.ToLower(p))
		return err == nil && filepath.IsLocal(rel)
	}
	return dentro(g.Exe) || g.InstallDir != nil && dentro(*g.InstallDir)
}

// LojaSemVinculo é um jogo da biblioteca instalado por uma loja, mas que ainda abre pelo executável.
type LojaSemVinculo struct {
	ID   int64  `json:"id"`
	Loja string `json:"loja"`
	// IDNaLoja confirma, na hora de ligar, que o jogo é o mesmo.
	IDNaLoja string `json:"id_na_loja"`
}

// LojasSemVinculo compara a biblioteca com as instalações da Steam e da Epic. Não usa a internet.
func (App) LojasSemVinculo() ([]LojaSemVinculo, error) {
	out := []LojaSemVinculo{}
	lib, err := abrirBiblioteca()
	if err != nil {
		return out, err
	}
	defer lib.Close()
	jogos, err := lib.List()
	if err != nil {
		return out, err
	}
	usados := map[string]bool{}
	var soltos []library.Game
	for _, g := range jogos {
		if g.Store != nil {
			usados[g.Store.Name+":"+g.Store.ID] = true
		} else {
			soltos = append(soltos, g)
		}
	}
	if len(soltos) == 0 {
		return out, nil
	}
	// Uma loja ausente ou ilegível só deixa de sugerir; a importação é que explica o erro.
	var achados []lojas.Jogo
	if raiz := raizSteam(); raiz != "" {
		achados, _ = lojas.JogosSteam(raiz)
	}
	daEpic, _ := jogosEpic()
	achados = append(achados, daEpic...)
	for _, g := range soltos {
		for _, a := range achados {
			if !usados[a.Loja+":"+a.ID] && mesmaInstalacao(g, a.Pasta) {
				out = append(out, LojaSemVinculo{g.ID, a.Loja, a.ID})
				break
			}
		}
	}
	return out, nil
}

// VincularLoja liga um jogo que já está na biblioteca à instalação da loja, e diz quem cuida do save.
func (App) VincularLoja(id int64, loja library.Store) error {
	if err := conferirLoja(&loja); err != nil {
		return err
	}
	fim, err := iniciarOperacao(id)
	if err != nil {
		return err
	}
	defer fim()
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	return lib.SetStore(id, loja)
}

// garantirNuvemNoCatalogo remonta, a partir do manifesto já baixado, um catálogo feito por uma versão
// que ainda não guardava quais lojas têm save na nuvem. Se falhar, a nuvem fica como desconhecida.
func garantirNuvemNoCatalogo() {
	atualizandoCatalogo.Lock()
	defer atualizandoCatalogo.Unlock()
	dados := pastaDados()
	if !catalogoSemNuvem(dados) {
		return
	}
	if _, err := catalog.Build(filepath.Join(dados, "manifest.yaml"), filepath.Join(dados, "catalog.db")); err != nil {
		registrar(dados, "ERRO", "não consegui remontar o catálogo: %v", err)
	}
}

func catalogoSemNuvem(dados string) bool {
	if _, err := os.Stat(filepath.Join(dados, "manifest.yaml")); err != nil {
		return false
	}
	cat, err := catalog.Open(filepath.Join(dados, "catalog.db"))
	if err != nil {
		return false
	}
	defer cat.Close()
	return !cat.HasCloudInfo()
}
