package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTrackerDescendentesEProcessoRelancado(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "jogo")
	tr := NewProcessTracker(10, dir)
	items := []ProcessInfo{{PID: 10, Started: 1}, {PID: 11, Parent: 10, Started: 2}, {PID: 12, Parent: 11, Started: 3}}
	if !tr.Refresh(items) || !tr.Contains(12) {
		t.Fatal("descendentes não reconhecidos")
	}
	items = []ProcessInfo{{PID: 20, Started: 4, Executable: filepath.Join(dir, "jogo.exe")}}
	if !tr.Refresh(items) || !tr.Contains(20) {
		t.Fatal("jogo relançado não reconhecido")
	}
	if tr.Refresh(nil) {
		t.Fatal("processos encerrados continuam ativos")
	}
}
func TestTrackerIgnoraPIDReutilizado(t *testing.T) {
	tr := NewProcessTracker(10, "")
	if !tr.Refresh([]ProcessInfo{{PID: 10, Started: 1}}) {
		t.Fatal("processo ausente")
	}
	if tr.Refresh([]ProcessInfo{{PID: 10, Started: 2}}) || tr.Contains(10) {
		t.Fatal("PID reutilizado foi associado")
	}
}

// O Windows não limpa o número do pai: um programa antigo pode apontar para o PID que o jogo recebeu depois.
func TestTrackerIgnoraProcessoMaisAntigoQueOPai(t *testing.T) {
	tr := NewProcessTracker(10, "")
	antigo := ProcessInfo{PID: 30, Parent: 10, Started: 1}
	if !tr.Refresh([]ProcessInfo{antigo, {PID: 10, Started: 5}, {PID: 11, Parent: 10, Started: 6}}) || !tr.Contains(11) {
		t.Fatal("jogo ou descendente não reconhecido")
	}
	if tr.Contains(30) || tr.Refresh([]ProcessInfo{antigo}) {
		t.Fatal("programa aberto antes do jogo foi tratado como parte dele")
	}
}

func TestTrackerEsquecePIDEncerradoDepoisDeAcharOsFilhos(t *testing.T) {
	tr := NewProcessTracker(10, "")
	tr.Refresh([]ProcessInfo{{PID: 10, Started: 1}})
	filho := ProcessInfo{PID: 11, Parent: 10, Started: 2}
	if !tr.Refresh([]ProcessInfo{filho}) {
		t.Fatal("o filho aberto logo antes de o pai fechar foi perdido")
	}
	// O PID 10 já foi de outro programa, que abriu o 40 e fechou entre duas leituras.
	if tr.Refresh([]ProcessInfo{{PID: 40, Parent: 10, Started: 9}}) {
		t.Fatal("filho de outro programa com o PID reaproveitado foi associado")
	}
}

// O jogo pode fechar antes da primeira leitura: a data de abertura dele precisa já estar anotada.
func TestTrackStartedIgnoraProgramaAntigoDepoisDeOJogoFechar(t *testing.T) {
	pid := uint32(os.Getpid())
	antigo := ProcessInfo{PID: 4_000_000_000, Parent: pid, Started: 1}
	if trackStarted(pid, "").Refresh([]ProcessInfo{antigo}) {
		t.Fatal("programa aberto antes do jogo foi tratado como parte dele")
	}
}
