package core

import (
	"errors"
	"fmt"
	"os/exec"
	"time"
)

// ErrStoreTimeout: a loja recebeu o pedido, mas nenhum processo do jogo apareceu no prazo.
var ErrStoreTimeout = errors.New("a loja não abriu o jogo no tempo esperado")

// ErrStoreCancelled: o usuário desistiu de esperar a loja abrir o jogo.
var ErrStoreCancelled = errors.New("a espera pelo jogo foi cancelada")

// StoreGame descreve um jogo aberto por uma loja e o que avisar durante a espera e a partida.
type StoreGame struct {
	// Key identifica o jogo para Parar e Voltar ao jogo; Dir é a pasta de instalação.
	Key, Dir string
	Launch   func() error
	// StartTimeout é quanto esperar pelo jogo; Quiet, a espera depois que ele fecha; Every, o intervalo de Tick.
	StartTimeout, Quiet, Every time.Duration
	Tick                       func()
	// Waiting é chamada cerca de uma vez por segundo até o jogo aparecer.
	Waiting func(time.Duration)
	Started func()
	// Closed segue a mesma regra de RunProcessWatched.
	Closed func(bool)
	// Cancel, quando fechado, encerra a espera pelo jogo. Depois que ele abre, não faz nada.
	Cancel <-chan struct{}
}

// RunStoreGame pede à loja que abra o jogo e o acompanha pela pasta de instalação: quem cria o
// processo é a loja, não este app. Devolve quanto tempo o jogo ficou aberto.
func RunStoreGame(g StoreGame) (time.Duration, error) {
	key := g.Key
	tracker := newDirTracker(g.Dir)
	if tracker == nil {
		return 0, &StartError{key, errors.New("a pasta do jogo é ampla demais para ser acompanhada")}
	}
	// O grupo fica vazio: serve só para reusar o fechamento por janela e por processo.
	group, err := prepareProcess(&exec.Cmd{})
	if err != nil {
		return 0, err
	}
	defer group.close()
	control := &stopControl{}
	defer registerProcess(key, control)()
	if err := g.Launch(); err != nil {
		return 0, &StartError{key, err}
	}
	asked := time.Now()
	lastBeat, lastWait := asked, asked
	for {
		processes, err := ListProcesses()
		if err != nil {
			return 0, &StartError{key, fmt.Errorf("não foi possível verificar os processos do jogo: %w", err)}
		}
		if tracker.Refresh(processes) {
			break
		}
		if time.Since(asked) > g.StartTimeout {
			return 0, &StartError{key, ErrStoreTimeout}
		}
		if g.Waiting != nil && time.Since(lastWait) >= time.Second {
			lastWait = time.Now()
			g.Waiting(time.Since(asked))
		}
		if g.Tick != nil && time.Since(lastBeat) >= g.Every {
			g.Tick()
			lastBeat = time.Now()
		}
		select {
		case <-g.Cancel:
			return 0, &StartError{key, ErrStoreCancelled}
		case <-time.After(200 * time.Millisecond):
		}
	}
	begin := time.Now()
	if g.Started != nil {
		g.Started()
	}
	if err := followProcesses(control, group, tracker, func() bool { return true }, g.Quiet, g.Every, g.Tick, g.Closed); err != nil {
		return 0, err
	}
	return max(0, time.Since(begin)-g.Quiet), nil
}

// newDirTracker acompanha só os processos de uma pasta. Devolve nil se a pasta for ampla demais.
func newDirTracker(dir string) *ProcessTracker {
	t := NewProcessTracker(0, dir)
	// O processo 0 é o pai de todos no Windows: sem tirá-lo, o sistema inteiro seria do jogo.
	delete(t.pids, 0)
	if t.dir == "" {
		return nil
	}
	return t
}

// DirRunning informa se há algum programa aberto a partir desta pasta.
func DirRunning(dir string) bool {
	tracker := newDirTracker(dir)
	if tracker == nil {
		return false
	}
	processes, err := ListProcesses()
	return err == nil && tracker.Refresh(processes)
}
