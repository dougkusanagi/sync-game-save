package core

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// StartError diz que o jogo nem chegou a abrir: nenhum processo dele ficou rodando.
type StartError struct {
	Prog string
	Err  error
}

func (e *StartError) Error() string { return fmt.Sprintf("não consegui abrir %s: %v", e.Prog, e.Err) }
func (e *StartError) Unwrap() error { return e.Err }

// RunProcess abre o jogo e espera o processo, seus descendentes e o intervalo quieto.
// tick renova a trava enquanto o jogo estiver aberto ou no intervalo de espera.
func RunProcess(prog string, args []string, cwd string, quiet, every time.Duration, tick func()) (int, error) {
	return RunProcessWatched(prog, args, cwd, quiet, every, tick, nil)
}

// RunProcessWatched também avisa por closed quando o jogo fecha, antes do fim do intervalo quieto.
func RunProcessWatched(prog string, args []string, cwd string, quiet, every time.Duration, tick func(), closed func(bool)) (int, error) {
	cmd := exec.Command(prog, args...)
	dir := filepath.Dir(prog)
	if dir == "." {
		dir = ""
	}
	if dir != "" {
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			dir = ""
		}
	}
	if cwd != "" {
		cmd.Dir = cwd
	} else {
		cmd.Dir = dir
	}
	group, err := prepareProcess(cmd)
	if err != nil {
		return 0, err
	}
	defer group.close()
	if err := cmd.Start(); err != nil {
		return 0, &StartError{prog, err}
	}
	tracker := trackStarted(uint32(cmd.Process.Pid), dir)
	if err := group.attach(cmd); err != nil {
		return 0, fmt.Errorf("não foi possível acompanhar o jogo: %w", err)
	}
	control := &stopControl{}
	defer registerProcess(prog, control)()
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	var finished bool
	var exitErr error
	ended := func() bool {
		if !finished {
			select {
			case exitErr = <-done:
				finished = true
			default:
			}
		}
		return finished
	}
	if err := followProcesses(control, group, tracker, ended, quiet, every, tick, closed); err != nil {
		return 0, err
	}
	if exitErr != nil {
		if _, ok := exitErr.(*exec.ExitError); !ok {
			return 0, exitErr
		}
	}
	if cmd.ProcessState == nil {
		return 0, fmt.Errorf("não foi possível obter o resultado do jogo")
	}
	code := cmd.ProcessState.ExitCode()
	if code < 0 {
		code = 1
	}
	return code, nil
}

// trackStarted acompanha um processo recém-aberto e já anota quando ele abriu. Sem isso, se ele fechar antes da
// primeira leitura, um programa antigo que aponte para o mesmo PID como pai seria tratado como parte do jogo.
// Deve rodar antes de attach e de Wait, quando o processo com certeza ainda aparece na lista.
func trackStarted(pid uint32, dir string) *ProcessTracker {
	tracker := NewProcessTracker(pid, dir)
	// Uma falha aqui se repete na primeira leitura de followProcesses, que a informa.
	if processes, err := ListProcesses(); err == nil {
		tracker.Refresh(processes)
	}
	return tracker
}

var (
	// LongSession é a partida mínima para avisar logo do fechamento. Um jogo que fecha para ser reaberto
	// pela loja faz isso no começo: nesse caso, só o intervalo quieto inteiro confirma o fim.
	LongSession = time.Minute
	closedAfter = 2 * time.Second
)

// followProcesses espera o fim dos processos do jogo e do intervalo quieto, e atende os pedidos de
// parada. ended informa se o processo inicial já terminou. closed recebe true quando uma partida longa
// parece ter terminado e false se o jogo voltar antes do fim do intervalo quieto.
func followProcesses(control *stopControl, group *processJob, tracker *ProcessTracker, ended func() bool, quiet, every time.Duration, tick func(), closed func(bool)) error {
	var gone time.Time
	begin := time.Now()
	told := false
	lastBeat := time.Now()
	for {
		now := time.Now()
		if tick != nil && now.Sub(lastBeat) >= every {
			tick()
			lastBeat = now
		}
		finished := ended()
		processes, err := ListProcesses()
		if err != nil {
			return fmt.Errorf("não foi possível verificar os processos do jogo: %w", err)
		}
		tracked := tracker.Refresh(processes)
		active, err := group.active()
		if err != nil {
			return fmt.Errorf("não foi possível verificar o grupo do jogo: %w", err)
		}
		if !finished || tracked || active {
			_ = control.takeRequest(func() error { return group.requestClose(tracker, processes) }, time.Now)
			if control.takeForce() {
				control.completeForce(group.forceStop(tracker, processes))
			}
			if told {
				told = false
				closed(false)
			}
			gone = time.Time{}
		} else if gone.IsZero() {
			control.finish()
			gone = now
		} else if now.Sub(gone) >= quiet {
			return nil
		} else if closed != nil && !told && gone.Sub(begin) >= LongSession && now.Sub(gone) >= closedAfter {
			told = true
			closed(true)
		}
		time.Sleep(200 * time.Millisecond)
	}
}
