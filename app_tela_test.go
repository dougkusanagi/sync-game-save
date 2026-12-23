package main

import "testing"

func TestAbrirEmTelaCheiaFicaGuardado(t *testing.T) {
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	for _, ligar := range []bool{true, false} {
		if err := (App{}).DefinirAbrirEmTelaCheia(ligar); err != nil {
			t.Fatal(err)
		}
		e, err := (App{}).Estado()
		if err != nil || e.AbrirEmTelaCheia != ligar || e.TelaCheia || querTelaCheia() != ligar {
			t.Fatal(e, err)
		}
	}
}
