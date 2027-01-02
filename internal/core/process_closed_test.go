package core

import (
	"os/exec"
	"strings"
	"testing"
	"time"
)

// partida simula os processos pelo relógio: abertos diz se o jogo está aberto em cada instante.
func partida(t *testing.T, longa time.Duration, abertos func(time.Duration) bool) string {
	t.Helper()
	l, c := LongSession, closedAfter
	t.Cleanup(func() { LongSession, closedAfter = l, c })
	LongSession, closedAfter = longa, 300*time.Millisecond
	group, err := prepareProcess(&exec.Cmd{})
	if err != nil {
		t.Fatal(err)
	}
	defer group.close()
	avisos := []string{}
	inicio := time.Now()
	tracker := newDirTracker(t.TempDir())
	err = followProcesses(&stopControl{}, group, tracker, func() bool { return !abertos(time.Since(inicio)) }, 3*time.Second, time.Hour, nil, func(fechado bool) {
		if fechado {
			avisos = append(avisos, "fechou")
		} else {
			avisos = append(avisos, "voltou")
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	return strings.Join(avisos, ",")
}

func TestFechamentoAvisadoAntesDoFimDaEspera(t *testing.T) {
	umaVez := func(d time.Duration) bool { return d < 500*time.Millisecond }
	if a := partida(t, 0, umaVez); a != "fechou" {
		t.Fatal(a)
	}
	// Uma partida curta pode ser o jogo reabrindo pela loja: só o fim da espera confirma.
	if a := partida(t, time.Minute, umaVez); a != "" {
		t.Fatal(a)
	}
	if a := partida(t, 0, func(d time.Duration) bool { return umaVez(d) || d > 2*time.Second && d < 4*time.Second }); a != "fechou,voltou,fechou" {
		t.Fatal(a)
	}
}
