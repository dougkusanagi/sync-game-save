package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"sync-game-save/internal/core"
)

func (c *cenarioJogo) gravar(t *testing.T, valor string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(c.save, "slot.sav"), []byte(valor), 0644); err != nil {
		t.Fatal(err)
	}
}

func (c *cenarioJogo) estado(t *testing.T, enviar bool, quando time.Time) string {
	t.Helper()
	e, err := vigia.conferir(c.dados, enviar, quando)
	if err != nil || len(e) != 1 || e[0].ID != c.id {
		t.Fatal(e, err)
	}
	return e[0].Estado
}

func (c *cenarioJogo) pasta() string { return filepath.Join(c.nuvem, "SyncGameSave", "games", "Jogo") }

func TestVigiaEnviaSaveAlteradoForaDoApp(t *testing.T) {
	c := novoCenario(t, "v1")
	inicio := time.Now()
	// Nunca sincronizado: mostra que falta enviar, mas espera o usuário.
	if s := c.estado(t, true, inicio); s != "enviar" {
		t.Fatal(s)
	}
	if s := c.estado(t, true, inicio.Add(time.Hour)); s != "enviar" {
		t.Fatal(s)
	}
	if r, err := primeiroBackup(c.dados, c.id); err != nil || r.Kind != "created" {
		t.Fatal(r, err)
	}
	if s := c.estado(t, true, inicio); s != "em_dia" {
		t.Fatal(s)
	}
	c.gravar(t, "jogado pela Steam")
	if s := c.estado(t, true, inicio); s != "enviar" {
		t.Fatal(s)
	}
	if s := c.estado(t, true, inicio.Add(time.Minute)); s != "enviar" {
		t.Fatal("enviou antes de o save parar de mudar", s)
	}
	if s := c.estado(t, false, inicio.Add(time.Hour)); s != "enviar" {
		t.Fatal("só consultar enviou o save", s)
	}
	if s := c.estado(t, true, inicio.Add(saveParado)); s != "em_dia" {
		t.Fatal(s)
	}
	if ids, err := core.ListSnapshots(c.pasta()); err != nil || len(ids) != 2 {
		t.Fatal(ids, err)
	}
	// Com o jogo aberto pelo app, o vigia não olha para ele.
	fim, err := iniciarOperacao(c.id)
	if err != nil {
		t.Fatal(err)
	}
	defer fim()
	if e, err := vigia.conferir(c.dados, true, inicio); err != nil || len(e) != 0 {
		t.Fatal(e, err)
	}
}

func TestConflitoResolvidoSemAbrirOJogo(t *testing.T) {
	for escolha, esperado := range map[string]string{"local": "deste PC", "nuvem": "do outro PC"} {
		c := novoCenario(t, "comum")
		if r, err := primeiroBackup(c.dados, c.id); err != nil || r.Kind != "created" {
			t.Fatal(r, err)
		}
		if err := resolverConflito(c.dados, c.id, escolha); err == nil {
			t.Fatal("resolveu um conflito que não existe")
		}
		outro := t.TempDir()
		if err := os.WriteFile(filepath.Join(outro, "slot.sav"), []byte("do outro PC"), 0644); err != nil {
			t.Fatal(err)
		}
		if _, err := core.CreateSnapshot(c.pasta(), []core.Root{{Label: c.save, Path: outro}}, "9_PC-B", "PC-B", nil); err != nil {
			t.Fatal(err)
		}
		c.gravar(t, "deste PC")
		if s := c.estado(t, true, time.Now().Add(time.Hour)); s != "conflito" {
			t.Fatal(s)
		}
		lados, err := (App{}).LadosDoConflito(c.id)
		if err != nil || lados.Local.Files != 1 || lados.Cloud.Device != "PC-B" {
			t.Fatal(lados, err)
		}
		if err := resolverConflito(c.dados, c.id, escolha); err != nil {
			t.Fatal(err)
		}
		if b, err := os.ReadFile(filepath.Join(c.save, "slot.sav")); err != nil || string(b) != esperado {
			t.Fatal(escolha, string(b), err)
		}
		if s := c.estado(t, false, time.Now()); s != "em_dia" {
			t.Fatal(s)
		}
		if l, err := core.ReadLock(c.pasta()); err != nil || l != nil {
			t.Fatal("a trava ficou presa", l, err)
		}
	}
}
