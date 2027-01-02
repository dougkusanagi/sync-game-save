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

func TestProgramaDeLoja(t *testing.T) {
	for exe, quer := range map[string]bool{
		`C:\Program Files (x86)\Steam\bin\cef\cef.win64\steamwebhelper.exe`: true,
		`C:\Program Files (x86)\Steam\Steam.exe`:                            true,
		`C:\Epic Games\Launcher\EpicGamesLauncher.exe`:                      true,
		`D:\SteamLibrary\steamapps\common\MONOMOON\MONOMOON.exe`:            false,
		`C:\Windows\explorer.exe`:                                           false,
		"":                                                                  false,
	} {
		if programaDeLoja(exe) != quer {
			t.Error(exe)
		}
	}
}
