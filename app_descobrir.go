package main

// Descoberta automática da pasta de save dos jogos que chegaram à biblioteca sem ela (ADR 0019).

import (
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"sync-game-save/internal/catalog"
	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
	"sync-game-save/internal/lojas"
)

// comSavesDoMotor completa o reconhecimento quando o catálogo não achou um save neste PC.
func comSavesDoMotor(rec *catalog.Recognition, pasta string, env core.Env) {
	if temSaveEscolhido(rec.SaveCandidates) {
		return
	}
	semCatalogo := len(rec.SaveCandidates) == 0
	for _, c := range catalog.EngineSaves(pasta, env) {
		if slices.ContainsFunc(rec.SaveCandidates, func(o catalog.SaveCandidate) bool { return strings.EqualFold(o.Resolved, c.Resolved) }) {
			continue
		}
		// O catálogo indica outra pasta: a do motor só vale se já tiver um save.
		c.Selected = c.Selected && (c.Exists || semCatalogo)
		rec.SaveCandidates = append(rec.SaveCandidates, c)
	}
}

// savesConhecidos repete o reconhecimento de um jogo da biblioteca: o save pode ter surgido depois.
func savesConhecidos(game library.Game) []string {
	game = comInstalacaoAtual(game)
	pasta := pastaDoJogo(game)
	cat, err := abrirCatalogo()
	if err == nil {
		defer cat.Close()
	} else {
		cat = nil
	}
	var rec catalog.Recognition
	if game.Store != nil {
		j, err := prepararJogoDaLoja(cat, lojas.Jogo{Loja: game.Store.Name, ID: game.Store.ID, Lancamento: game.Store.Launch, Nome: game.Name, Pasta: pasta})
		if err != nil {
			return nil
		}
		rec = j.Reconhecimento
	} else {
		env := core.SystemEnv(pasta)
		if cat != nil && game.CatalogID != nil {
			// Só vale se a pasta ainda for reconhecida como o mesmo jogo.
			if r, err := cat.Recognize(pasta, env, runtime.GOOS == "windows"); err == nil && r.CatalogID != nil && *r.CatalogID == *game.CatalogID {
				rec = r
			}
		}
		comSavesDoMotor(&rec, pasta, env)
	}
	var out []string
	for _, c := range rec.SaveCandidates {
		if c.Selected {
			out = append(out, c.Logical)
		}
	}
	return out
}

func pastaDoJogo(game library.Game) string {
	if game.InstallDir != nil && *game.InstallDir != "" {
		return *game.InstallDir
	}
	return filepath.Dir(game.Exe)
}

var raizesDeSave = []string{"<winLocalAppData>", "<winAppData>", "<home>/AppData/LocalLow", "<winDocuments>/My Games", "<winDocuments>", "<home>/Saved Games"}

// savesDaPartida procura, nas pastas comuns, uma com o nome exato do jogo e arquivos gravados desde o
// início da partida. Outros programas também gravam ali: sem o nome igual, não dá para escolher sozinho.
func savesDaPartida(game library.Game, inicio time.Time) []string {
	pasta := pastaDoJogo(game)
	nomes := map[string]bool{}
	for _, n := range []string{game.Name, semDemo(game.Name), strings.TrimSuffix(filepath.Base(game.Exe), filepath.Ext(game.Exe)), filepath.Base(pasta)} {
		if n = normalizarNome(n); len(n) >= 3 {
			nomes[n] = true
		}
	}
	env := envDoJogo(pasta, game.Store)
	// Alguns sistemas de arquivos arredondam a data.
	desde := inicio.Add(-2 * time.Second)
	recente := func(i os.FileInfo) bool { return !i.ModTime().Before(desde) }
	for _, raiz := range raizesDeSave {
		dir, ok := core.Resolve(raiz, env)
		if !ok {
			continue
		}
		var candidatas []string
		for _, e := range subpastas(dir) {
			candidatas = append(candidatas, e)
			// Muitos jogos usam Estúdio/Jogo.
			for _, s := range subpastas(filepath.Join(dir, e)) {
				candidatas = append(candidatas, e+"/"+s)
			}
		}
		for _, c := range candidatas {
			if !nomes[normalizarNome(c[strings.LastIndexByte(c, '/')+1:])] {
				continue
			}
			logical := raiz + "/" + c
			if catalog.HasSaveFile(filepath.Join(dir, filepath.FromSlash(c)), recente) && catalog.ExistingCandidate(logical, env).Small() {
				return []string{logical}
			}
		}
	}
	return nil
}

func subpastas(dir string) []string {
	itens, _ := os.ReadDir(dir)
	var out []string
	for _, i := range itens {
		if i.IsDir() {
			out = append(out, i.Name())
		}
	}
	return out
}

func semDemo(nome string) string {
	nome = strings.TrimSpace(nome)
	if len(nome) > 5 && strings.EqualFold(nome[len(nome)-5:], " demo") {
		return strings.TrimSpace(nome[:len(nome)-5])
	}
	return nome
}

// guardarSaves grava os caminhos num jogo que ainda não tem nenhum. Nunca troca a escolha do usuário.
func guardarSaves(dados string, id int64, caminhos []string) (bool, error) {
	if len(caminhos) == 0 {
		return false, nil
	}
	operacoesBiblioteca.Lock()
	defer operacoesBiblioteca.Unlock()
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return false, err
	}
	defer lib.Close()
	g, err := lib.Get(id)
	if err != nil || len(g.SavePaths) > 0 {
		return false, err
	}
	if err := lib.UpdateGame(id, library.NewGame{Name: g.Name, Exe: g.Exe, InstallDir: g.InstallDir, CatalogID: g.CatalogID, SavePaths: caminhos}); err != nil {
		return false, err
	}
	registrar(dados, "INFO", "jogo %d: pasta de save descoberta: %s", id, strings.Join(caminhos, "; "))
	return true, nil
}

// completarBiblioteca procura o save dos jogos que estão sem ele e corrige os que esperam por uma
// Steam Cloud que não existe. Devolve se algo mudou.
func completarBiblioteca(dados string) bool {
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return false
	}
	jogos, err := lib.List()
	lib.Close()
	if err != nil {
		return false
	}
	var ids []uint64
	for _, g := range jogos {
		if esperaSteamCloud(g) {
			if id, err := strconv.ParseUint(g.Store.ID, 10, 64); err == nil {
				ids = append(ids, id)
			}
		}
	}
	fichasSteam(ids...)
	mudou := false
	for _, g := range jogos {
		// A procura lê o disco e pode demorar: o jogo só fica reservado para gravar.
		var caminhos []string
		if len(g.SavePaths) == 0 {
			caminhos = savesConhecidos(g)
		}
		if len(caminhos) == 0 && !esperaSteamCloud(g) {
			continue
		}
		fim, err := iniciarOperacao(g.ID)
		if err != nil {
			continue
		}
		if corrigirNuvem(dados, g) {
			mudou = true
		}
		if len(caminhos) > 0 {
			ok, err := guardarSaves(dados, g.ID, caminhos)
			if err != nil {
				registrar(dados, "ERRO", "jogo %d: não consegui guardar a pasta de save: %v", g.ID, err)
			}
			mudou = mudou || ok
		}
		fim()
	}
	return mudou
}

func esperaSteamCloud(g library.Game) bool {
	return g.Store != nil && g.Store.Name == lojas.Steam && g.Store.Cloud == library.CloudStore
}

// corrigirNuvem passa o save para o app quando nem o catálogo, nem a conta, nem a loja da Steam
// indicam nuvem para o jogo: esperar por ela deixaria o save sem proteção.
func corrigirNuvem(dados string, g library.Game) bool {
	if !esperaSteamCloud(g) || !semSteamCloud(g.Store.ID) {
		return false
	}
	if _, conta := contaSteamLocal(); lojas.UsaSteamCloud(raizSteam(), conta, g.Store.ID) {
		return false
	}
	if g.CatalogID != nil {
		cat, err := abrirCatalogo()
		if err != nil {
			return false
		}
		defer cat.Close()
		if tem, err := cat.StoreCloud(*g.CatalogID, lojas.Steam); err != nil || tem {
			return false
		}
	}
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return false
	}
	defer lib.Close()
	// O usuário pode ter mudado o jogo durante a consulta.
	if g, err = lib.Get(g.ID); err != nil || !esperaSteamCloud(g) {
		return false
	}
	novo := *g.Store
	novo.Cloud = library.CloudApp
	if lib.SetStore(g.ID, novo) != nil {
		return false
	}
	registrar(dados, "INFO", "jogo %d: a Steam não guarda este save; o app passa a sincronizá-lo", g.ID)
	return true
}
