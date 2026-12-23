package main

import (
	"strings"
	"testing"

	"sync-game-save/internal/library"
)

func TestVersoesMostramDetalhesEGuardam(t *testing.T) {
	c := novoCenario(t, "um")
	lib, err := library.Open(c.dados + "/library.db")
	if err != nil {
		t.Fatal(err)
	}
	if err := lib.AddPlaytime(c.id, 3600, 1); err != nil {
		t.Fatal(err)
	}
	lib.Close()
	if r, err := primeiroBackup(c.dados, c.id); err != nil || r.Kind != "created" {
		t.Fatal(r, err)
	}
	ver := func() []VersaoSave {
		t.Helper()
		v, err := (App{}).Versoes(c.id)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	v := ver()
	if len(v) != 1 || !v[0].IgualLocal || v[0].Arquivos == 0 || v[0].Bytes == 0 || v[0].TempoSecs == nil || *v[0].TempoSecs != 3600 || v[0].Guardada {
		t.Fatalf("%+v", v)
	}
	if err := (App{}).GuardarVersao(c.id, v[0].ID, "  Antes do chefe  ", true); err != nil {
		t.Fatal(err)
	}
	c.gravar(t, "outro save")
	v = ver()
	if !v[0].Guardada || v[0].Nome != "Antes do chefe" || v[0].TempoSecs == nil || v[0].IgualLocal {
		t.Fatalf("%+v", v)
	}
	if err := (App{}).GuardarVersao(c.id, v[0].ID, "ignorado", false); err != nil {
		t.Fatal(err)
	}
	if v = ver(); v[0].Guardada || v[0].Nome != "" || v[0].TempoSecs == nil {
		t.Fatalf("%+v", v)
	}
	if err := (App{}).GuardarVersao(c.id, v[0].ID, strings.Repeat("é", 61), true); err == nil {
		t.Fatal("aceitou um nome longo demais")
	}
	if err := (App{}).GuardarVersao(c.id, "1_NAO-EXISTE", "", true); err == nil {
		t.Fatal("aceitou uma versão que não existe")
	}
}
