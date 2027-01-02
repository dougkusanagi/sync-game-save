package main

import "testing"

func TestPartidaInterrompidaApareceAteSerDispensada(t *testing.T) {
	c := novoCenario(t, "save")
	ver := func() []PartidaInterrompida {
		t.Helper()
		e, err := (App{}).Estado()
		if err != nil {
			t.Fatal(err)
		}
		return e.PartidasInterrompidas
	}
	// Uma partida que termina não deixa nada.
	marcarPartida(c.dados, c.id, true)
	marcarPartida(c.dados, c.id, false)
	separarPartidasInterrompidas(c.dados)
	if l := ver(); len(l) != 0 {
		t.Fatal(l)
	}
	marcarPartida(c.dados, c.id, true)
	if l := ver(); len(l) != 0 {
		t.Fatal("uma partida em andamento não é interrompida", l)
	}
	// O app fechou no meio e abriu de novo.
	separarPartidasInterrompidas(c.dados)
	separarPartidasInterrompidas(c.dados)
	if l := ver(); len(l) != 1 || l[0].ID != c.id || l[0].Nome != "Jogo" || l[0].Quando == 0 {
		t.Fatal(l)
	}
	if err := (App{}).DispensarPartidas(); err != nil {
		t.Fatal(err)
	}
	if l := ver(); len(l) != 0 {
		t.Fatal(l)
	}
}

func TestPartidaNormalNaoFicaAberta(t *testing.T) {
	c := novoCenario(t, "")
	if _, err := c.jogar(OpcoesJogar{}); err != nil {
		t.Fatal(err)
	}
	lib, _ := abrirBiblioteca()
	defer lib.Close()
	if p, err := lerPartidas(lib, chavePartidasAbertas); err != nil || len(p) != 0 {
		t.Fatal(p, err)
	}
}
