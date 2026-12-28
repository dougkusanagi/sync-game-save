package lojas

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func gravar(t *testing.T, p, texto string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(texto), 0644); err != nil {
		t.Fatal(err)
	}
}

func manifesto(id, nome, pasta, estado string) string {
	return "\"AppState\"\n{\n\t\"appid\"\t\t\"" + id + "\"\n\t\"name\"\t\t\"" + nome + "\"\n\t\"StateFlags\"\t\t\"" + estado + "\"\n\t\"installdir\"\t\t\"" + pasta + "\"\n}\n"
}

func TestLerVDFComEscapesComentariosEArquivoCortado(t *testing.T) {
	v := lerVDF("// aviso\n\"Raiz\" { \"Caminho\" \"D:\\\\Jogos\" \"Nome\" \"Um \\\"bom\\\" jogo\" \"Sub\" { \"a\" \"1\" } }").bloco("raiz")
	if v.texto("caminho") != `D:\Jogos` || v.texto("nome") != `Um "bom" jogo` || v.bloco("sub").texto("a") != "1" {
		t.Fatalf("%#v", v)
	}
	for _, cortado := range []string{"", "\"a", "\"a\" {", "}}}", "\"a\" \"b\\"} {
		lerVDF(cortado) // não pode travar nem entrar em pânico
	}
}

func TestJogosSteamDeVariasBibliotecas(t *testing.T) {
	raiz, outra := t.TempDir(), filepath.Join(t.TempDir(), "Biblioteca [2]")
	gravar(t, filepath.Join(raiz, "steamapps", "libraryfolders.vdf"),
		"\"libraryfolders\" { \"0\" { \"path\" \""+strings.ReplaceAll(raiz, `\`, `\\`)+"\" } \"1\" { \"path\" \""+strings.ReplaceAll(outra, `\`, `\\`)+"\" } \"2\" { \"path\" \"Z:\\\\sumiu\" } }")
	acf := func(b, id, nome, pasta, estado string) {
		gravar(t, filepath.Join(b, "steamapps", "appmanifest_"+id+".acf"), manifesto(id, nome, pasta, estado))
		if !strings.Contains(pasta, "..") && pasta != "SemPasta" {
			os.MkdirAll(filepath.Join(b, "steamapps", "common", pasta), 0755)
		}
	}
	acf(raiz, "10", "Zelda-like", "Zelda", "4")
	acf(outra, "20", "Aventura", "Aventura", "6") // instalado, com atualização pendente
	acf(outra, "30", "Baixando", "Baixando", "1026")
	acf(outra, "40", "Fuga", `..\\..\\fora`, "4")
	acf(outra, "50", "Sumiu", "SemPasta", "4")
	acf(raiz, "228980", "Steamworks Common Redistributables", "Steamworks Shared", "4")
	jogos, err := JogosSteam(raiz)
	if err != nil || len(jogos) != 2 || jogos[0].Nome != "Aventura" || jogos[1].ID != "10" {
		t.Fatalf("%+v %v", jogos, err)
	}
	if j, ok := JogoSteam(raiz, "20"); !ok || j.Pasta != filepath.Join(outra, "steamapps", "common", "Aventura") {
		t.Fatal(j, ok)
	}
	if _, ok := JogoSteam(raiz, "99"); ok {
		t.Fatal("achou um jogo que não está instalado")
	}
	if _, err := JogosSteam(t.TempDir()); !os.IsNotExist(err) {
		t.Fatal("sem Steam deveria informar que não existe", err)
	}
}

func TestUsaSteamCloudSoComArquivosRegistrados(t *testing.T) {
	raiz := t.TempDir()
	conta := ContaSteam("76561197960265729")
	if conta != "1" || ContaSteam("abc") != "" || ContaSteam("5") != "" {
		t.Fatal(conta)
	}
	gravar(t, filepath.Join(raiz, "userdata", "1", "10", "remotecache.vdf"), "\"10\" { \"ChangeNumber\" \"3\" \"save.dat\" { \"size\" \"9\" } }")
	gravar(t, filepath.Join(raiz, "userdata", "1", "20", "remotecache.vdf"), "\"20\" { \"ChangeNumber\" \"0\" \"ostype\" \"16\" }")
	if !UsaSteamCloud(raiz, conta, "10") || UsaSteamCloud(raiz, conta, "20") || UsaSteamCloud(raiz, conta, "30") || UsaSteamCloud(raiz, "", "10") || UsaSteamCloud(raiz, conta, "../10") {
		t.Fatal("detecção errada")
	}
}

func TestJogosEpicIgnoraDLCEngineEInstalacaoIncompleta(t *testing.T) {
	dir, jogo := t.TempDir(), t.TempDir()
	gravar(t, filepath.Join(jogo, "Bin", "Jogo.exe"), "exe")
	item := func(arquivo string, extra map[string]any) {
		m := map[string]any{"DisplayName": "Jogo Épico", "InstallLocation": jogo, "LaunchExecutable": "Bin/Jogo.exe", "AppName": "Abc123", "MainGameAppName": "Abc123",
			"CatalogNamespace": "ns1", "CatalogItemId": "item1", "AppCategories": []string{"public", "games", "applications"}}
		for k, v := range extra {
			m[k] = v
		}
		b, _ := json.Marshal(m)
		gravar(t, filepath.Join(dir, arquivo), string(b))
	}
	item("a.item", nil)
	item("dlc.item", map[string]any{"AppName": "Dlc", "DisplayName": "DLC"})
	item("ue.item", map[string]any{"AppName": "UE_5", "MainGameAppName": "UE_5", "AppCategories": []string{"public", "engines"}})
	item("meio.item", map[string]any{"AppName": "Meio", "MainGameAppName": "", "bIsIncompleteInstall": true})
	item("mal.item", map[string]any{"AppName": "x&calc", "MainGameAppName": ""})
	item("fora.item", map[string]any{"AppName": "Fora", "MainGameAppName": "", "DisplayName": "Fora", "LaunchExecutable": "../../windows/cmd.exe"})
	gravar(t, filepath.Join(dir, "ruim.item"), "{")
	jogos, err := JogosEpic(dir)
	if err != nil || len(jogos) != 2 {
		t.Fatalf("%+v %v", jogos, err)
	}
	if jogos[1].Nome != "Jogo Épico" || jogos[1].Lancamento != "ns1:item1:Abc123" || jogos[1].Exe != filepath.Join(jogo, "Bin", "Jogo.exe") {
		t.Fatalf("%+v", jogos[1])
	}
	if jogos[0].Nome != "Fora" || jogos[0].Exe != "" {
		t.Fatal("aceitou um executável fora da pasta do jogo", jogos[0].Exe)
	}
}

func TestUsoSteamLeTempoEUltimaPartida(t *testing.T) {
	raiz := t.TempDir()
	gravar(t, filepath.Join(raiz, "userdata", "1", "config", "localconfig.vdf"), `"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" {
		"10" { "LastPlayed" "1700000000" "Playtime" "90" }
		"20" { "LastPlayed" "0" }
		"30" { "LastPlayed" "-5" "Playtime" "2" }
		"40" "solto" } } } } }`)
	uso := UsoSteam(raiz, "1")
	if len(uso) != 2 || uso["10"] != (Uso{1700000000, 5400}) || uso["30"] != (Uso{0, 120}) {
		t.Fatal(uso)
	}
	if len(UsoSteam(raiz, "2")) != 0 || len(UsoSteam("", "1")) != 0 || len(UsoSteam(raiz, "")) != 0 {
		t.Fatal("sem o arquivo não há uso")
	}
}

func TestJogoSteamInformaOTamanho(t *testing.T) {
	raiz := t.TempDir()
	gravar(t, filepath.Join(raiz, "steamapps", "libraryfolders.vdf"), `"libraryfolders" { }`)
	gravar(t, filepath.Join(raiz, "steamapps", "appmanifest_10.acf"), `"AppState" { "appid" "10" "name" "Um" "StateFlags" "4" "installdir" "Um" "SizeOnDisk" "52428800000" }`)
	gravar(t, filepath.Join(raiz, "steamapps", "common", "Um", "a.txt"), "x")
	jogos, err := JogosSteam(raiz)
	if err != nil || len(jogos) != 1 || jogos[0].Tamanho != 52428800000 {
		t.Fatal(jogos, err)
	}
}
