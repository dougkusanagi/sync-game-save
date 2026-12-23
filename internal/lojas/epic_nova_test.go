package lojas

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestJogosEpicNovaLeAUltimaLinhaDeCadaInstalacao(t *testing.T) {
	raiz, base := t.TempDir(), t.TempDir()
	pasta := func(nome string) string {
		p := filepath.Join(base, nome)
		gravar(t, filepath.Join(p, "Jogo.exe"), "exe")
		return p
	}
	texto := "{\"version\":1,\"entries\":6}\n"
	linha := func(id, nome, item string, completa bool, exe string) {
		b, _ := json.Marshal(map[string]any{"installationId": id, "complete": completa, "dir": pasta(nome), "namespace": "ns", "itemId": item, "artifactId": "App" + id, "launchExecutable": exe})
		texto += string(b) + "\n"
	}
	linha("1", "Drifter", "item1", false, "Jogo.exe") // ainda baixando; a linha seguinte termina
	linha("1", "Drifter", "item1", true, "/Jogo.exe") // a Epic grava alguns com barra no início
	linha("2", "SemCatalogo", "item2", true, "../../fora.exe")
	linha("3", "Baixando", "item3", false, "Jogo.exe")
	linha("4", "Dlc", "item4", true, "Jogo.exe")
	linha("5", "Motor", "item5", true, "Jogo.exe")
	texto += "{\"installationId\":\"6\",\"comple" // linha cortada
	if _, err := JogosEpicNova(raiz); !os.IsNotExist(err) {
		t.Fatal("sem o arquivo deveria informar que não existe", err)
	}
	gravar(t, filepath.Join(raiz, "installations.jsonl"), texto)
	gravar(t, filepath.Join(raiz, "cache", "prod", "catalog-cache.json"), `{"items":{
		"item1":{"item":{"title":"Hyper Light Drifter","categories":[{"path":"games"}],"mainGameItem":null,"customAttributes":{"CloudSaveFolder":{"value":"{AppData}/x"}}}},
		"item4":{"item":{"title":"DLC","categories":[{"path":"games"}],"mainGameItem":{"id":"item1"}}},
		"item5":{"item":{"title":"Unreal","categories":[{"path":"engines"}]}}}}`)
	jogos, err := JogosEpicNova(raiz)
	if err != nil || len(jogos) != 2 {
		t.Fatalf("%+v %v", jogos, err)
	}
	a, b := jogos[0], jogos[1]
	if a.Nome != "Hyper Light Drifter" || a.ID != "App1" || a.Lancamento != "ns:item1:App1" || a.Nuvem != "sim" || a.Exe != filepath.Join(base, "Drifter", "Jogo.exe") {
		t.Fatalf("%+v", a)
	}
	if b.Nome != "SemCatalogo" || b.Nuvem != "" || b.Exe != "" {
		t.Fatalf("%+v", b)
	}
	gravar(t, filepath.Join(raiz, "cache", "prod", "catalog-cache.json"), "{")
	if jogos, err := JogosEpicNova(raiz); err != nil || len(jogos) != 4 {
		t.Fatalf("cache ruim não pode esconder os jogos: %+v %v", jogos, err)
	}
}
