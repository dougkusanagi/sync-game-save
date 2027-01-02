package core

import (
	"errors"
	"fmt"
	"os/exec"
	"time"
)

// ErrStoreTimeout: a loja recebeu o pedido, mas nenhum processo do jogo apareceu no prazo.
var ErrStoreTimeout = errors.New("a loja não abriu o jogo no tempo esperado")

// RunStoreGame pede à loja que abra o jogo e o acompanha pela pasta de instalação: quem cria o
// processo é a loja, não este app. key identifica o jogo para Parar e Voltar ao jogo.
// Devolve quanto tempo o jogo ficou aberto. started é chamada quando o jogo aparece; closed segue RunProcessWatched.
func RunStoreGame(key, dir string, launch func() error, startTimeout, quiet, every time.Duration, tick, started func(), closed func(bool)) (time.Duration, error) {
	tracker := newDirTracker(dir)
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
	if err := launch(); err != nil {
		return 0, &StartError{key, err}
	}
	limit := time.Now().Add(startTimeout)
	lastBeat := time.Now()
	for {
		processes, err := ListProcesses()
		if err != nil {
			return 0, &StartError{key, fmt.Errorf("não foi possível verificar os processos do jogo: %w", err)}
		}
		if tracker.Refresh(processes) {
			break
		}
		if time.Now().After(limit) {
			return 0, &StartError{key, ErrStoreTimeout}
		}
		if tick != nil && time.Since(lastBeat) >= every {
			tick()
			lastBeat = time.Now()
		}
		time.Sleep(200 * time.Millisecond)
	}
	begin := time.Now()
	if started != nil {
		started()
	}
	if err := followProcesses(control, group, tracker, func() bool { return true }, quiet, every, tick, closed); err != nil {
		return 0, err
	}
	return max(0, time.Since(begin)-quiet), nil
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
