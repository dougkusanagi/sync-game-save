package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

func TestDiarioDaSteamReconheceSoAPerguntaQueFicaSemResposta(t *testing.T) {
	arquivo := filepath.Join(t.TempDir(), "console_log.txt")
	linha := func(id, texto string) string {
		return "[2027-01-01 21:55:35] GameAction [AppID " + id + ", ActionID 1] : LaunchApp " + texto + "\n"
	}
	anotar := func(texto string) {
		f, err := os.OpenFile(arquivo, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0644)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		f.WriteString(texto)
	}
	pergunta := `waiting for user response to SynchronizingCloud "syncfailed"`
	anotar(linha("10", pergunta))
	d := novoDiarioSteam(arquivo, "10")
	t0 := time.Now()
	depois := t0.Add(respostaPendente)
	if d.esperandoResposta(t0) || d.esperandoResposta(depois) {
		t.Fatal("contou uma pergunta de outra abertura")
	}
	// Toda abertura normal tem perguntas que a Steam responde sozinha, e outros jogos não interessam.
	anotar(linha("100", pergunta) + linha("10", `waiting for user response to CreatingProcess ""`) + linha("10", `continues with user response "CreatingProcess"`))
	if d.esperandoResposta(t0) || d.esperandoResposta(depois) {
		t.Fatal("confundiu uma abertura normal com uma pergunta")
	}
	inteira := linha("10", pergunta)
	anotar(inteira[:50])
	d.esperandoResposta(t0)
	anotar(inteira[50:])
	if d.esperandoResposta(t0) || !d.esperandoResposta(depois) {
		t.Fatal("não reconheceu a pergunta sem resposta")
	}
	anotar(linha("10", `changed task to Completed with ""`))
	if d.esperandoResposta(depois) {
		t.Fatal("a pergunta já foi respondida")
	}
	// A Steam recomeça o arquivo.
	os.WriteFile(arquivo, []byte(linha("10", pergunta)), 0644)
	if d.esperandoResposta(t0) || !d.esperandoResposta(depois) {
		t.Fatal("perdeu a pergunta depois que o arquivo recomeçou")
	}
	vazio := diarioSteam{}
	if vazio.esperandoResposta(depois) {
		t.Fatal("sem Steam não há pergunta")
	}
}

func TestEsperaAvisaADemoraUmaVez(t *testing.T) {
	var estados []string
	avisar := avisarEspera(library.Store{Name: "epic", ID: "A"}, func(e string) { estados = append(estados, e) })
	avisar(time.Second)
	avisar(demoraDaLoja)
	avisar(demoraDaLoja + time.Second)
	if strings.Join(estados, ",") != "loja_demora" {
		t.Fatal(estados)
	}
}

func TestCancelarEsperaSoltaATrava(t *testing.T) {
	c := cenarioLoja(t, library.CloudStore, "save")
	abrirEndereco = func(string) error {
		if !(App{}).CancelarEspera(c.id) {
			t.Error("a espera deveria poder ser cancelada")
		}
		return nil
	}
	r, err := c.jogar(OpcoesJogar{})
	if err != nil || r.Kind != "cancelled" {
		t.Fatal(r, err)
	}
	if _, err := os.Stat(filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo", "lock.json")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a trava ficou para trás", err)
	}
	if (App{}).CancelarEspera(c.id) || core.ProcessRunning("") {
		t.Fatal("a espera já acabou")
	}
}
