package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"sync-game-save/internal/achievements"
	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

type OpcoesJogar struct {
	Forcar         bool    `json:"forcar"`
	Conflito       *string `json:"conflito"`
	SemSincronizar bool    `json:"sem_sincronizar"`
}

// ResultadoJogar tem o mesmo formato JSON da versão Rust (campo kind).
type ResultadoJogar struct {
	Kind     string            `json:"kind"`
	PC       *string           `json:"pc,omitempty"`
	Local    *core.SideSummary `json:"local,omitempty"`
	Cloud    *core.SideSummary `json:"cloud,omitempty"`
	ExitCode *int              `json:"exit_code,omitempty"`
	Synced   *bool             `json:"synced,omitempty"`
	Notice   *string           `json:"notice,omitempty"`
}

var (
	jogosAbertos   = map[int64]bool{}
	jogosAbertosMu sync.Mutex
	// emitirEstado envia o andamento ao frontend; os testes trocam por uma função própria.
	emitirEstado = func(e JogoEstado) {
		if app := application.Get(); app != nil {
			app.Event.Emit("jogo-estado", e)
		}
	}
)

func iniciarOperacao(id int64) (func(), error) {
	jogosAbertosMu.Lock()
	defer jogosAbertosMu.Unlock()
	if jogosAbertos[id] {
		return nil, errors.New("Este jogo está aberto ou sendo sincronizado. Aguarde terminar antes de tentar novamente.")
	}
	jogosAbertos[id] = true
	return func() {
		jogosAbertosMu.Lock()
		delete(jogosAbertos, id)
		jogosAbertosMu.Unlock()
	}, nil
}

func (App) Jogar(id int64, opcoes *OpcoesJogar) (ResultadoJogar, error) {
	var o OpcoesJogar
	if opcoes != nil {
		o = *opcoes
	}
	pelaLoja := abrePelaLoja(id)
	jogou, voltou := false, false
	voltar := func() {
		if !voltou {
			voltou = true
			trazerDeVolta(pelaLoja)
		}
	}
	emit := func(estado string) {
		emitirEstado(JogoEstado{ID: id, Estado: estado})
		switch estado {
		case "jogando":
			// O jogo pode ter voltado depois de parecer fechado: o app volta de novo quando ele fechar.
			jogou, voltou = true, false
		case "conferindo", "salvando":
			voltar()
		}
	}
	// Jogos da Steam fecham e voltam pela Steam: a espera cobre esse intervalo.
	r, err := jogar(pastaDados(), id, o, 15*time.Second, 2*time.Minute, emit)
	if err != nil {
		emit("erro")
	} else {
		emit("pronto")
	}
	if jogou {
		voltar()
	}
	if err == nil && r.Kind == "finished" {
		// Depois de jogar, as conquistas mudam: atualiza o cache sem travar a resposta.
		go func() { _, _ = conquistasDoJogo(id, true, achievements.NetHTTP{}, int64(agora())) }()
	}
	if jogou {
		// Sem esperar a próxima conferência: o PC pode ser desligado logo depois da partida.
		go sincronizarPerfil(pastaDados())
	}
	avisarResultadoDoJogo(r, err)
	return r, err
}

func abrePelaLoja(id int64) bool {
	lib, err := abrirBiblioteca()
	if err != nil {
		return false
	}
	defer lib.Close()
	game, err := lib.Get(id)
	return err == nil && game.Store != nil
}

func (App) PararJogo(id int64) (*bool, error) {
	lib, err := abrirBiblioteca()
	if err != nil {
		return nil, err
	}
	defer lib.Close()
	game, err := lib.Get(id)
	if err != nil {
		return nil, err
	}
	found, still, err := core.StopProcess(game.Exe)
	if err != nil || !found {
		return nil, err
	}
	return &still, nil
}

func (App) ForcarParadaJogo(id int64) (bool, error) {
	lib, err := abrirBiblioteca()
	if err != nil {
		return false, err
	}
	defer lib.Close()
	game, err := lib.Get(id)
	if err != nil {
		return false, err
	}
	return core.ForceStopProcess(game.Exe)
}

func agora() uint64 { return uint64(time.Now().Unix()) }

func contagemSync(dados string, ok bool) {
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return
	}
	defer lib.Close()
	ler := func(chave string) int64 {
		v, err := lib.Setting(chave)
		if err != nil || v == nil {
			return 0
		}
		n, _ := strconv.ParseInt(*v, 10, 64)
		return n
	}
	if !ok {
		_ = lib.SetSetting("sync_ok_streak", "0")
		return
	}
	atual := ler("sync_ok_streak") + 1
	melhor := max(ler("sync_best_streak"), atual)
	_ = lib.SetSetting("sync_ok_streak", strconv.FormatInt(atual, 10))
	_ = lib.SetSetting("sync_best_streak", strconv.FormatInt(melhor, 10))
}

func jogar(dados string, id int64, o OpcoesJogar, quiet, every time.Duration, emit func(string)) (ResultadoJogar, error) {
	// Um envio automático em andamento termina antes; sem isto, Jogar seria recusado por causa dele.
	envioAutomatico.Lock()
	fim, err := iniciarOperacao(id)
	envioAutomatico.Unlock()
	if err != nil {
		return ResultadoJogar{}, err
	}
	defer fim()
	registrar(dados, "INFO", "jogo %d: abrindo (sem sincronizar: %t)", id, o.SemSincronizar)
	r, err := jogarInterno(dados, id, o, quiet, every, func(estado string) {
		if estado == "jogando" {
			marcarPartida(dados, id, true)
		}
		emit(estado)
	})
	marcarPartida(dados, id, false)
	if errors.Is(err, core.ErrStoreCancelled) {
		r, err = ResultadoJogar{Kind: "cancelled"}, nil
	}
	if err != nil {
		contagemSync(dados, false)
		registrar(dados, "ERRO", "jogo %d: %v", id, err)
	} else {
		registrar(dados, "INFO", "jogo %d: %s", id, descreverResultado(r))
	}
	return r, err
}

func descreverResultado(r ResultadoJogar) string {
	partes := []string{r.Kind}
	if r.ExitCode != nil {
		partes = append(partes, fmt.Sprintf("código de saída %d", *r.ExitCode))
	}
	if r.Synced != nil {
		partes = append(partes, fmt.Sprintf("sincronizado: %t", *r.Synced))
	}
	if r.PC != nil {
		partes = append(partes, "em uso em "+*r.PC)
	}
	if r.Notice != nil {
		partes = append(partes, *r.Notice)
	}
	return strings.Join(partes, "; ")
}

func raizesDoJogo(game library.Game) ([]core.Root, error) {
	if len(game.SavePaths) == 0 {
		return nil, errors.New("Este jogo ainda não tem uma pasta de save. Indique onde ele guarda o progresso para poder sincronizar.")
	}
	base := ""
	if game.InstallDir != nil {
		base = *game.InstallDir
	}
	env := envDoJogo(base, game.Store)
	var roots []core.Root
	for _, logical := range game.SavePaths {
		// Pasta escolhida à mão e sem marcador conhecido: o caminho absoluto vale como está.
		if !strings.HasPrefix(logical, "<") {
			roots = append(roots, core.Root{Label: logical, Path: logical})
			continue
		}
		p, ok := core.Resolve(logical, env)
		if !ok {
			return nil, fmt.Errorf("Não consegui encontrar a pasta de save \"%s\" neste PC.", logical)
		}
		roots = append(roots, core.Root{Label: logical, Path: p})
	}
	return roots, nil
}

func jogarInterno(dados string, id int64, o OpcoesJogar, quiet, every time.Duration, emit func(string)) (ResultadoJogar, error) {
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return ResultadoJogar{}, err
	}
	game, err := lib.Get(id)
	var syncDir, device *string
	if err == nil {
		syncDir, err = lib.Setting("sync_dir")
	}
	if err == nil {
		device, err = lib.Setting("device")
	}
	pasta, manter := "", 0
	if err == nil {
		pasta, err = pastaNaNuvem(lib, game)
	}
	if err == nil {
		manter, err = versoesAManter(lib)
	}
	lib.Close()
	if err != nil {
		return ResultadoJogar{}, err
	}
	nomeDoPC := nomePCPadrao()
	if device != nil {
		nomeDoPC = *device
	}
	game = comInstalacaoAtual(game)
	if game.Store != nil && jogoAberto(game) {
		return ResultadoJogar{}, errors.New("Este jogo já está aberto. Feche-o e abra por aqui, para o app guardar o save quando você terminar.")
	}
	if len(game.SavePaths) == 0 {
		// O save pode ter surgido desde que o jogo entrou na biblioteca, ou haver um para restaurar.
		if caminhos := savesConhecidos(game); len(caminhos) > 0 {
			if ok, err := guardarSaves(dados, id, caminhos); err != nil {
				return ResultadoJogar{}, err
			} else if ok {
				game.SavePaths = caminhos
			}
		}
	}
	executar := func(beat func()) (int, error) {
		var code int
		var tempo time.Duration
		var err error
		abriu := true
		fechou := func(fechado bool) {
			if fechado {
				emit("conferindo")
			} else {
				emit("jogando")
			}
		}
		if game.Store != nil {
			abriu = false
			tempo, err = abrirPelaLoja(game, quiet, every, beat, func() { abriu = true; emit("jogando") }, fechou, emit)
		} else {
			emit("jogando")
			inicio := time.Now()
			code, err = core.RunProcessWatched(game.Exe, nil, "", quiet, every, beat, fechou)
			// O tempo conta mesmo se o jogo caiu; a espera final por processos restantes não entra.
			tempo = time.Since(inicio) - quiet
		}
		secs := int64(tempo / time.Second)
		if !abriu {
			return 0, err
		}
		if l, e := library.Open(filepath.Join(dados, "library.db")); e == nil {
			_ = l.AddPlaytime(id, secs, int64(agora()))
			l.Close()
		}
		if err != nil && game.Store != nil {
			return 0, err
		}
		if err != nil {
			return 0, fmt.Errorf("Não consegui abrir o jogo: %w. Confira o caminho do executável.", err)
		}
		return code, nil
	}
	finalizado := func(code int, synced bool, notice string) ResultadoJogar {
		return ResultadoJogar{Kind: "finished", ExitCode: &code, Synced: &synced, Notice: &notice}
	}
	pelaLoja := game.Store != nil && game.Store.Cloud == library.CloudStore
	if len(game.SavePaths) == 0 {
		inicio := time.Now()
		code, err := executar(nil)
		if err != nil {
			return ResultadoJogar{}, err
		}
		if synced, notice, ok := aprenderSave(dados, game, inicio); ok {
			return finalizado(code, synced, notice), nil
		}
		if pelaLoja {
			return finalizado(code, true, "O save fica com a nuvem da "+nomesDasLojas[game.Store.Name]+"."), nil
		}
		return finalizado(code, false, "Jogo fechado. Falta indicar onde ele guarda o save, em Editar jogo."), nil
	}
	if o.SemSincronizar {
		code, err := executar(nil)
		if err != nil {
			return ResultadoJogar{}, err
		}
		return finalizado(code, false, "Jogo fechado. O save não foi sincronizado."), nil
	}

	eng, err := montarEngine(dados, game, pasta, syncDir, nomeDoPC)
	if err != nil {
		return ResultadoJogar{}, err
	}
	soltar, err := core.GuardGame(eng.GameDir)
	if err != nil {
		return ResultadoJogar{}, err
	}
	defer soltar()
	jdir := filepath.Join(eng.StateDir, "journal")
	emit("sincronizando")
	if err := core.JournalBegin(jdir, game.Name, "abrir", eng.Now); err != nil {
		return ResultadoJogar{}, err
	}
	antes := eng.BeforeLaunch
	if pelaLoja {
		antes = eng.BeforeStoreLaunch
	}
	before, beforeErr := antes(o.Forcar)
	if beforeErr == nil && before.Status == core.SyncConflict && o.Conflito != nil {
		choice := core.UseCloud
		if *o.Conflito == "local" {
			choice = core.UseLocal
		}
		if beforeErr = eng.Resolve(choice); beforeErr == nil {
			before = core.BeforeResult{Status: core.Ready}
		}
	}
	if err := core.JournalEnd(jdir, game.Name); err != nil {
		return ResultadoJogar{}, err
	}
	if beforeErr != nil {
		return ResultadoJogar{}, beforeErr
	}
	aoAbrir := ""
	switch before.Status {
	case core.SyncConflict:
		return ResultadoJogar{Kind: "conflict", Local: before.Local, Cloud: before.Cloud}, nil
	case core.LockedByOther:
		pc := before.Device
		return ResultadoJogar{Kind: "locked", PC: &pc}, nil
	case core.RestoredFromCloud:
		aoAbrir = "O save da pasta de sincronização foi restaurado antes de abrir (o anterior ficou em backup). "
	case core.UploadedLocal:
		aoAbrir = "O save deste PC foi enviado antes de abrir. "
		anotarTempoDeJogo(dados, id, eng)
	}
	roots := eng.Roots
	batida := func() { _ = core.HeartbeatLock(eng.GameDir, eng.Device, agora()) }
	// Um erro de acompanhamento não garante que o grupo tenha terminado:
	// a trava e os saves ficam como estão até ser possível confirmar o encerramento.
	code, err := executar(batida)
	if err != nil {
		var naoAbriu *core.StartError
		if errors.As(err, &naoAbriu) {
			// O jogo nem abriu: sem isto, os outros PCs veriam o jogo em uso por 10 minutos.
			_ = core.ReleaseLock(eng.GameDir, eng.Device)
		}
		return ResultadoJogar{}, err
	}
	emit("salvando")
	if err := core.JournalBegin(jdir, game.Name, "fechar", eng.Now); err != nil {
		return ResultadoJogar{}, err
	}
	eng.Now = agora()
	aoSair := eng.AfterExit
	if pelaLoja {
		aoSair = eng.AfterStoreExit
	}
	created, err := aoSair(batida)
	if errors.Is(err, core.ErrCloudChanged) {
		if err := core.JournalEnd(jdir, game.Name); err != nil {
			return ResultadoJogar{}, err
		}
		local, nuvem, err := eng.Sides()
		if err != nil {
			return ResultadoJogar{}, err
		}
		pc := "Outro PC"
		if nuvem.Device != "" {
			pc = nuvem.Device
		}
		r := finalizado(code, false, pc+" enviou um save enquanto você jogava aqui. Nada foi trocado: escolha qual manter.")
		r.Local, r.Cloud = &local, &nuvem
		return r, nil
	}
	if err != nil {
		return ResultadoJogar{}, err
	}
	if err := core.JournalEnd(jdir, game.Name); err != nil {
		return ResultadoJogar{}, err
	}
	digest := ""
	if idx, err := core.ScanRoots(roots); err == nil {
		digest = idx.Digest()
	}
	l, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return ResultadoJogar{}, err
	}
	err = l.RecordSync(id, digest, int64(agora()))
	l.Close()
	if err != nil {
		return ResultadoJogar{}, err
	}
	contagemSync(dados, true)
	if created {
		anotarTempoDeJogo(dados, id, eng)
		limparVersoesAntigas(dados, id, eng.GameDir, manter)
	}
	aoFechar := "Save sem mudanças depois de jogar."
	if created {
		aoFechar = "Save enviado para a pasta de sincronização."
	}
	return finalizado(code, true, aoAbrir+aoFechar), nil
}

// aprenderSave procura o save depois da primeira partida e guarda a primeira cópia dele.
func aprenderSave(dados string, game library.Game, inicio time.Time) (synced bool, notice string, ok bool) {
	caminhos := savesConhecidos(game)
	if len(caminhos) == 0 {
		caminhos = savesDaPartida(game, inicio)
	}
	if ok, err := guardarSaves(dados, game.ID, caminhos); err != nil || !ok {
		if err != nil {
			registrar(dados, "ERRO", "jogo %d: não consegui guardar a pasta de save: %v", game.ID, err)
		}
		return false, "", false
	}
	const achei = "Descobri onde este jogo guarda o save"
	r, err := primeiroBackupReservado(dados, game.ID)
	switch {
	case err != nil:
		return false, achei + ", mas não consegui fazer a primeira cópia: " + err.Error(), true
	case r.Kind == "created" || r.Kind == "already_synced" || r.Kind == "store_decides":
		return true, achei + " e guardei a primeira cópia.", true
	case r.Kind == "needs_decision":
		return false, achei + ". A pasta de sincronização já tem outra versão: abra o jogo de novo para escolher qual manter.", true
	}
	return false, achei + ". A primeira cópia ainda não foi feita: envie o save pela página do jogo.", true
}

// montarEngine reúne pasta de sync, saves e estado local de um jogo. pasta é o nome da pasta do
// jogo na nuvem (ver pastaNaNuvem).
func montarEngine(dados string, game library.Game, pasta string, syncDir *string, device string) (core.Engine, error) {
	game = comInstalacaoAtual(game)
	if syncDir == nil {
		return core.Engine{}, errors.New("Escolha primeiro a pasta de sincronização, em Configurações.")
	}
	if info, err := os.Stat(*syncDir); err != nil || !info.IsDir() {
		return core.Engine{}, fmt.Errorf("A pasta de sincronização (%s) não está disponível. Confira se o OneDrive ou o serviço de nuvem está ativo, ou jogue sem sincronizar.", *syncDir)
	}
	roots, err := raizesDoJogo(game)
	if err != nil {
		return core.Engine{}, err
	}
	return core.Engine{
		GameDir:  filepath.Join(*syncDir, "SyncGameSave", "games", pasta),
		Roots:    roots,
		StateDir: filepath.Join(dados, "state", strconv.FormatInt(game.ID, 10)),
		Device:   device,
		Now:      agora(),
	}, nil
}
