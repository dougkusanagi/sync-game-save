package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAlertaDaNuvemSoDepoisDeDurar(t *testing.T) {
	v := vigiaNuvem{}
	t0 := time.Now()
	if v.anotar("parado", t0) || v.alertaAtual() != "" {
		t.Fatal("alertou cedo demais")
	}
	// O serviço voltou a enviar: a contagem recomeça.
	v.anotar("", t0.Add(nuvemParada-time.Minute))
	if v.anotar("parado", t0.Add(nuvemParada)) {
		t.Fatal("somou problemas separados")
	}
	if !v.anotar("parado", t0.Add(2*nuvemParada)) || v.alertaAtual() != "parado" {
		t.Fatal("não alertou")
	}
	if v.anotar("parado", t0.Add(3*nuvemParada)) {
		t.Fatal("repetiu o alerta")
	}
	if !v.anotar("", t0.Add(4*nuvemParada)) || v.alertaAtual() != "" {
		t.Fatal("o alerta deveria sumir")
	}
}

func TestProblemaNaNuvem(t *testing.T) {
	raiz := t.TempDir()
	t.Setenv("OneDrive", raiz)
	pasta := filepath.Join(raiz, "saves")
	situacoes := map[string]situacaoArquivo{"a": arquivoEnviado, "b": arquivoEnviado, "novo": arquivoPendente}
	for nome := range situacoes {
		p := filepath.Join(pasta, "SyncGameSave", nome)
		escrever(t, p, "x")
		quando := time.Now().Add(-time.Hour)
		if nome == "novo" {
			quando = time.Now()
		}
		os.Chtimes(p, quando, quando)
	}
	aberto := true
	ver := func(pasta string) string {
		return problemaNaNuvem(pasta, func(p string) (bool, error) { return aberto, nil }, func(p string) situacaoArquivo { return situacoes[filepath.Base(p)] })
	}
	if p := ver(pasta); p != "" {
		t.Fatal("um arquivo recém-gravado ainda está no prazo:", p)
	}
	situacoes["b"] = arquivoPendente
	if p := ver(pasta); !strings.Contains(p, "OneDrive não está enviando") {
		t.Fatal(p)
	}
	situacoes["b"] = arquivoSemServico
	if p := ver(pasta); p == "" {
		t.Fatal("um arquivo que o serviço não assumiu também está parado")
	}
	// Sem nenhum arquivo enviado, não dá para saber: o app não inventa um problema.
	situacoes["a"] = arquivoSemServico
	if p := ver(pasta); p != "" {
		t.Fatal(p)
	}
	aberto = false
	if p := ver(pasta); !strings.Contains(p, "OneDrive não está aberto") {
		t.Fatal(p)
	}
	if p := ver(t.TempDir()); p != "" {
		t.Fatal("uma pasta comum não depende de serviço:", p)
	}
}
