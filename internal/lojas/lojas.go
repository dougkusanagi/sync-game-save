// Package lojas lê os jogos instalados pela Steam e pela Epic Games Store. Só lê arquivos dos
// launchers: nunca grava nada neles.
package lojas

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

const (
	Steam = "steam"
	Epic  = "epic"
)

// Jogo é um jogo instalado por uma loja.
type Jogo struct {
	Loja string
	// ID é o appid na Steam e o AppName na Epic.
	ID string
	// Lancamento é o que a Epic pede no endereço de abertura; vazio na Steam.
	Lancamento string
	Nome       string
	Pasta      string
	// Exe vem só da Epic; a Steam não informa o executável.
	Exe string
	// Nuvem é o que a própria loja informa sobre guardar o save: "sim", "nao" ou vazio, se não informa.
	Nuvem string
	// Tamanho é o espaço em disco, em bytes; 0 quando a loja não informa.
	Tamanho int64
}

// JogosSteam lista os jogos instalados em todas as bibliotecas da Steam.
func JogosSteam(raiz string) ([]Jogo, error) {
	bibliotecas, err := bibliotecasSteam(raiz)
	if err != nil {
		return nil, err
	}
	jogos := []Jogo{}
	vistos := map[string]bool{}
	for _, b := range bibliotecas {
		// Uma biblioteca em disco removível pode estar fora do ar: as outras continuam valendo.
		arquivos, _ := filepath.Glob(filepath.Join(escaparGlob(b), "steamapps", "appmanifest_*.acf"))
		for _, arq := range arquivos {
			if j, ok := jogoSteam(b, arq); ok && !vistos[j.ID] {
				vistos[j.ID] = true
				jogos = append(jogos, j)
			}
		}
	}
	ordenar(jogos)
	return jogos, nil
}

// JogoSteam devolve um jogo instalado, pela pasta em que ele está agora.
func JogoSteam(raiz, appid string) (Jogo, bool) {
	bibliotecas, err := bibliotecasSteam(raiz)
	if err != nil {
		return Jogo{}, false
	}
	for _, b := range bibliotecas {
		if j, ok := jogoSteam(b, filepath.Join(b, "steamapps", "appmanifest_"+appid+".acf")); ok {
			return j, true
		}
	}
	return Jogo{}, false
}

func bibliotecasSteam(raiz string) ([]string, error) {
	bruto, err := os.ReadFile(filepath.Join(raiz, "steamapps", "libraryfolders.vdf"))
	if errors.Is(err, os.ErrNotExist) {
		bruto, err = os.ReadFile(filepath.Join(raiz, "config", "libraryfolders.vdf"))
	}
	if err != nil {
		return nil, err
	}
	out := []string{raiz}
	vistas := map[string]bool{normal(raiz): true}
	for chave, v := range lerVDF(string(bruto)).bloco("libraryfolders") {
		if _, err := strconv.Atoi(chave); err != nil {
			continue
		}
		pasta := ""
		switch t := v.(type) {
		case string: // formato antigo
			pasta = t
		case vdf:
			pasta = t.texto("path")
		}
		if pasta != "" && !vistas[normal(pasta)] {
			vistas[normal(pasta)] = true
			out = append(out, pasta)
		}
	}
	return out, nil
}

func jogoSteam(biblioteca, manifesto string) (Jogo, bool) {
	bruto, err := os.ReadFile(manifesto)
	if err != nil {
		return Jogo{}, false
	}
	app := lerVDF(string(bruto)).bloco("appstate")
	id, nome, pasta := app.texto("appid"), app.texto("name"), app.texto("installdir")
	estado, _ := strconv.Atoi(app.texto("stateflags"))
	// O bit 4 diz que o jogo está todo instalado.
	if !AppidValido(id) || nome == "" || estado&4 == 0 || ferramentaSteam(id, nome) {
		return Jogo{}, false
	}
	if pasta == "" || pasta == ".." || strings.ContainsAny(pasta, `/\`) {
		return Jogo{}, false
	}
	dir := filepath.Join(biblioteca, "steamapps", "common", pasta)
	if !ehPasta(dir) {
		return Jogo{}, false
	}
	tamanho, _ := strconv.ParseInt(app.texto("sizeondisk"), 10, 64)
	return Jogo{Loja: Steam, ID: id, Nome: nome, Pasta: dir, Tamanho: max(0, tamanho)}, true
}

// AppidValido confere o identificador antes de usá-lo em caminhos e endereços.
func AppidValido(id string) bool {
	return id != "" && len(id) <= 10 && strings.Trim(id, "0123456789") == ""
}

// ferramentaSteam reconhece os componentes que a Steam instala junto com os jogos.
func ferramentaSteam(id, nome string) bool {
	return id == "228980" || strings.HasPrefix(nome, "Proton ") || strings.HasPrefix(nome, "Steam Linux Runtime")
}

// UsaSteamCloud informa se a Steam já sincronizou arquivos deste jogo para esta conta. É o registro
// que a própria Steam mantém dos arquivos na nuvem dela.
func UsaSteamCloud(raiz, conta, appid string) bool {
	if conta == "" || !AppidValido(appid) {
		return false
	}
	bruto, err := os.ReadFile(filepath.Join(raiz, "userdata", conta, appid, "remotecache.vdf"))
	if err != nil {
		return false
	}
	for _, v := range lerVDF(string(bruto)).bloco(appid) {
		if _, arquivo := v.(vdf); arquivo {
			return true
		}
	}
	return false
}

// Uso é quanto e quando a conta jogou, segundo a loja.
type Uso struct{ UltimaVez, Segundos int64 }

// UsoSteam lê o tempo de jogo que a Steam mostra na biblioteca dela, por número do jogo.
func UsoSteam(raiz, conta string) map[string]Uso {
	out := map[string]Uso{}
	if raiz == "" || conta == "" {
		return out
	}
	bruto, err := os.ReadFile(filepath.Join(raiz, "userdata", conta, "config", "localconfig.vdf"))
	if err != nil {
		return out
	}
	apps := lerVDF(string(bruto)).bloco("userlocalconfigstore").bloco("software").bloco("valve").bloco("steam").bloco("apps")
	for id, v := range apps {
		app, ok := v.(vdf)
		if !ok {
			continue
		}
		ultima, _ := strconv.ParseInt(app.texto("lastplayed"), 10, 64)
		minutos, _ := strconv.ParseInt(app.texto("playtime"), 10, 64)
		if ultima > 0 || minutos > 0 {
			out[id] = Uso{UltimaVez: max(0, ultima), Segundos: max(0, minutos) * 60}
		}
	}
	return out
}

// ContaSteam converte o SteamID64 no número usado pela pasta userdata.
func ContaSteam(id64 string) string {
	const base = 76561197960265728
	n, err := strconv.ParseUint(id64, 10, 64)
	if err != nil || n <= base {
		return ""
	}
	return strconv.FormatUint(n-base, 10)
}

type itemEpic struct {
	DisplayName         string   `json:"DisplayName"`
	InstallLocation     string   `json:"InstallLocation"`
	LaunchExecutable    string   `json:"LaunchExecutable"`
	AppName             string   `json:"AppName"`
	MainGameAppName     string   `json:"MainGameAppName"`
	CatalogNamespace    string   `json:"CatalogNamespace"`
	CatalogItemID       string   `json:"CatalogItemId"`
	AppCategories       []string `json:"AppCategories"`
	IsIncompleteInstall bool     `json:"bIsIncompleteInstall"`
}

// JogosEpic lista os jogos instalados pela Epic, lidos da pasta Manifests do launcher.
func JogosEpic(manifests string) ([]Jogo, error) {
	entradas, err := os.ReadDir(manifests)
	if err != nil {
		return nil, err
	}
	jogos := []Jogo{}
	for _, e := range entradas {
		if e.IsDir() || !strings.EqualFold(filepath.Ext(e.Name()), ".item") {
			continue
		}
		bruto, err := os.ReadFile(filepath.Join(manifests, e.Name()))
		if err != nil {
			continue
		}
		var i itemEpic
		if json.Unmarshal([]byte(strings.TrimPrefix(string(bruto), "\ufeff")), &i) != nil {
			continue
		}
		if j, ok := i.jogo(); ok {
			jogos = append(jogos, j)
		}
	}
	ordenar(jogos)
	return jogos, nil
}

func (i itemEpic) jogo() (Jogo, bool) {
	// DLC aponta para o jogo principal; a Unreal Engine e os plugins não são da categoria "games".
	dlc := i.MainGameAppName != "" && i.MainGameAppName != i.AppName
	if dlc || i.IsIncompleteInstall || i.DisplayName == "" || !CodigoEpicValido(i.AppName) || !ehPasta(i.InstallLocation) {
		return Jogo{}, false
	}
	if len(i.AppCategories) > 0 {
		jogo := false
		for _, c := range i.AppCategories {
			jogo = jogo || c == "games"
		}
		if !jogo {
			return Jogo{}, false
		}
	}
	j := Jogo{Loja: Epic, ID: i.AppName, Nome: i.DisplayName, Pasta: filepath.Clean(i.InstallLocation), Lancamento: i.AppName}
	if CodigoEpicValido(i.CatalogNamespace) && CodigoEpicValido(i.CatalogItemID) {
		j.Lancamento = i.CatalogNamespace + ":" + i.CatalogItemID + ":" + i.AppName
	}
	if exe := filepath.FromSlash(i.LaunchExecutable); exe != "" && filepath.IsLocal(exe) {
		if info, err := os.Stat(filepath.Join(j.Pasta, exe)); err == nil && info.Mode().IsRegular() {
			j.Exe = filepath.Join(j.Pasta, exe)
		}
	}
	return j, true
}

// CodigoEpicValido confere um identificador da Epic antes de usá-lo num endereço.
func CodigoEpicValido(s string) bool {
	if s == "" || len(s) > 128 {
		return false
	}
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_' || c == '.') {
			return false
		}
	}
	return true
}

func ordenar(jogos []Jogo) {
	sort.SliceStable(jogos, func(i, j int) bool { return strings.ToLower(jogos[i].Nome) < strings.ToLower(jogos[j].Nome) })
}

func normal(p string) string { return strings.ToLower(filepath.Clean(p)) }

func ehPasta(p string) bool {
	info, err := os.Stat(p)
	return p != "" && err == nil && info.IsDir()
}

// escaparGlob protege os colchetes de um caminho; no Windows, [ em Glob abre uma classe.
func escaparGlob(p string) string { return strings.ReplaceAll(p, "[", "[[]") }
