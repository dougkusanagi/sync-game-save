package main

import (
	"errors"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

// EstadoSave é a comparação real entre o save deste PC e a pasta de sincronização.
type EstadoSave struct {
	ID int64 `json:"id"`
	// Estado é um core.SaveStatus ou "indisponivel", quando não foi possível conferir.
	Estado string `json:"estado"`
	PC     string `json:"pc"`
}

const (
	saveIndisponivel = "indisponivel"
	intervaloVigia   = time.Minute
	// saveParado é o tempo sem mudanças antes de um envio automático: o jogo pode estar gravando.
	saveParado = 2 * time.Minute
)

// leituraSave evita calcular os hashes de novo enquanto os arquivos não mudam.
type leituraSave struct {
	marca string
	desde time.Time
	local core.Index
	falha string
}

type vigiaSaves struct {
	mu       sync.Mutex
	leituras map[string]leituraSave
}

var (
	vigia = vigiaSaves{leituras: map[string]leituraSave{}}
	// envioAutomatico fica preso durante um envio do vigia, para Jogar esperar em vez de recusar.
	envioAutomatico sync.Mutex
)

// EstadosDosSaves compara o save de cada jogo com a pasta de sincronização, sem mudar nada. Jogos
// abertos ou em sincronização ficam de fora.
func (App) EstadosDosSaves() ([]EstadoSave, error) {
	return vigia.conferir(pastaDados(), false, time.Now())
}

// conferir lê o estado de cada jogo. Com enviar, manda para a pasta os saves que mudaram fora do app.
func (v *vigiaSaves) conferir(dados string, enviar bool, agora time.Time) ([]EstadoSave, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return nil, err
	}
	defer lib.Close()
	jogos, err := lib.List()
	if err != nil {
		return nil, err
	}
	out := []EstadoSave{}
	for _, g := range jogos {
		if len(g.SavePaths) == 0 || ocupado(g.ID) {
			continue
		}
		out = append(out, v.conferirJogo(dados, lib, g, enviar, agora))
	}
	return out, nil
}

func ocupado(id int64) bool {
	jogosAbertosMu.Lock()
	defer jogosAbertosMu.Unlock()
	return jogosAbertos[id]
}

func (v *vigiaSaves) conferirJogo(dados string, lib *library.Library, g library.Game, enviar bool, agora time.Time) EstadoSave {
	out := EstadoSave{ID: g.ID, Estado: saveIndisponivel}
	g, eng, err := engineNaBiblioteca(dados, lib, g.ID)
	if err != nil {
		return out
	}
	marca, err := core.Fingerprint(eng.Roots)
	if err != nil {
		return out
	}
	// A pasta de estado identifica o jogo e a pasta de dados.
	l := v.leituras[eng.StateDir]
	if l.marca != marca {
		local, err := core.ScanRoots(eng.Roots)
		if err != nil {
			return out
		}
		l = leituraSave{marca: marca, desde: agora, local: local}
		v.leituras[eng.StateDir] = l
	}
	estado, pc, err := eng.SaveState(l.local)
	if err != nil {
		return out
	}
	out.Estado, out.PC = string(estado), pc
	if !enviar || estado != core.SaveToSend || agora.Sub(l.desde) < saveParado || jogoAbertoPorFora(g) {
		return out
	}
	if pode, err := eng.CanSendUnattended(l.local); err != nil || !pode {
		return out
	}
	envioAutomatico.Lock()
	r, err := primeiroBackup(dados, g.ID)
	envioAutomatico.Unlock()
	falha := ""
	switch {
	case err != nil:
		falha = err.Error()
	case r.Kind == "created" || r.Kind == "already_synced":
		registrar(dados, "INFO", "jogo %d: save alterado fora do app enviado", g.ID)
		out.Estado = string(core.SaveSynced)
	default:
		falha = r.Kind
	}
	// A mesma falha se repete a cada minuto: vai ao registro uma vez só.
	if falha != "" && falha != l.falha {
		registrar(dados, "ERRO", "jogo %d: não consegui enviar o save alterado fora do app: %s", g.ID, falha)
	}
	l.falha = falha
	v.leituras[eng.StateDir] = l
	return out
}

// jogoAbertoPorFora procura também um jogo aberto sem este app, pela pasta dele.
func jogoAbertoPorFora(g library.Game) bool {
	pasta := filepath.Dir(g.Exe)
	if g.InstallDir != nil && *g.InstallDir != "" {
		pasta = *g.InstallDir
	}
	return jogoAberto(g) || core.DirRunning(pasta)
}

// vigiarSaves confere os saves a cada minuto e avisa a interface quando algo muda.
func vigiarSaves() {
	var ultimo []EstadoSave
	for {
		estados, err := vigia.conferir(pastaDados(), true, time.Now())
		if err == nil && !slices.Equal(estados, ultimo) {
			ultimo = estados
			if app := application.Get(); app != nil {
				app.Event.Emit("saves-estado", estados)
			}
		}
		time.Sleep(intervaloVigia)
	}
}

// LadosDoConflito resume os dois saves de um jogo.
type LadosDoConflito struct {
	Local core.SideSummary `json:"local"`
	Cloud core.SideSummary `json:"cloud"`
}

func (App) LadosDoConflito(id int64) (LadosDoConflito, error) {
	_, eng, err := engineDoId(pastaDados(), id)
	if err != nil {
		return LadosDoConflito{}, err
	}
	local, nuvem, err := eng.Sides()
	return LadosDoConflito{local, nuvem}, err
}

// ResolverConflito aplica a escolha do usuário sem abrir o jogo. O lado descartado fica guardado: o da
// pasta em Versões, e o deste PC nos backups.
func (App) ResolverConflito(id int64, escolha string) error {
	return resolverConflito(pastaDados(), id, escolha)
}

func resolverConflito(dados string, id int64, escolha string) error {
	lado := core.UseCloud
	switch escolha {
	case "local":
		lado = core.UseLocal
	case "nuvem":
	default:
		return errors.New("Escolha qual save manter.")
	}
	envioAutomatico.Lock()
	fim, err := iniciarOperacao(id)
	envioAutomatico.Unlock()
	if err != nil {
		return err
	}
	defer fim()
	game, eng, err := engineDoId(dados, id)
	if err != nil {
		return err
	}
	if jogoAbertoPorFora(game) {
		return errors.New("Feche o jogo antes de escolher o save.")
	}
	soltar, err := core.GuardGame(eng.GameDir)
	if err != nil {
		return err
	}
	defer soltar()
	status, lock, err := core.LockState(eng.GameDir, eng.Device, eng.Now)
	if err != nil {
		return err
	}
	if status == core.LockHeldByOther {
		return errors.New("O jogo parece estar aberto em " + lock.Device + ". Feche-o lá antes de escolher.")
	}
	local, err := core.ScanRoots(eng.Roots)
	if err != nil {
		return err
	}
	// Entre abrir a pergunta e responder, a situação pode ter mudado.
	estado, _, err := eng.SaveState(local)
	if err != nil {
		return err
	}
	if estado != core.SaveConflict {
		return errors.New("Este jogo não tem mais dois saves diferentes. Nada foi alterado.")
	}
	jdir := filepath.Join(eng.StateDir, "journal")
	if err := core.JournalBegin(jdir, game.Name, "conflito", eng.Now); err != nil {
		return err
	}
	if err := eng.Resolve(lado); err != nil {
		return err
	}
	// Resolve reserva o jogo para abrir em seguida; aqui ele continua fechado.
	if err := core.ReleaseLock(eng.GameDir, eng.Device); err != nil {
		return err
	}
	if err := core.JournalEnd(jdir, game.Name); err != nil {
		return err
	}
	registrar(dados, "INFO", "jogo %d: conflito resolvido com o save %s", id, escolha)
	if local, err = core.ScanRoots(eng.Roots); err != nil {
		return err
	}
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return err
	}
	defer lib.Close()
	return lib.RecordSync(id, local.Digest(), int64(agora()))
}
