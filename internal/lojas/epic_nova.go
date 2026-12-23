package lojas

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// instalacaoEpic é uma linha do installations.jsonl, a lista de jogos do launcher da Epic refeito em
// 2026 (com.epicgames.eglv2). Ele não usa mais a pasta Manifests em ProgramData.
type instalacaoEpic struct {
	ID         string `json:"installationId"`
	Completa   bool   `json:"complete"`
	Pasta      string `json:"dir"`
	Namespace  string `json:"namespace"`
	Item       string `json:"itemId"`
	App        string `json:"artifactId"`
	Executavel string `json:"launchExecutable"`
}

type catalogoEpic struct {
	Items map[string]struct {
		Item struct {
			Title      string `json:"title"`
			Categories []struct {
				Path string `json:"path"`
			} `json:"categories"`
			MainGameItem     json.RawMessage `json:"mainGameItem"`
			CustomAttributes map[string]struct {
				Value string `json:"value"`
			} `json:"customAttributes"`
		} `json:"item"`
	} `json:"items"`
}

// JogosEpicNova lista os jogos instalados pelo launcher novo da Epic, a partir da pasta de dados dele.
func JogosEpicNova(raiz string) ([]Jogo, error) {
	bruto, err := os.ReadFile(filepath.Join(raiz, "installations.jsonl"))
	if err != nil {
		return nil, err
	}
	// A lista cresce por linhas: a última de cada instalação é a que vale. A primeira é o cabeçalho.
	ultimas := map[string]instalacaoEpic{}
	for _, linha := range strings.Split(string(bruto), "\n") {
		var i instalacaoEpic
		if json.Unmarshal([]byte(linha), &i) == nil && i.ID != "" {
			ultimas[i.ID] = i
		}
	}
	// O nome e a categoria ficam num cache que a Epic pode apagar: sem ele, vale o nome da pasta.
	var cat catalogoEpic
	if b, err := os.ReadFile(filepath.Join(raiz, "cache", "prod", "catalog-cache.json")); err == nil {
		_ = json.Unmarshal(b, &cat)
	}
	jogos := []Jogo{}
	for _, i := range ultimas {
		item := itemEpic{
			DisplayName: filepath.Base(i.Pasta), InstallLocation: i.Pasta, AppName: i.App,
			LaunchExecutable: strings.TrimLeft(i.Executavel, `/\`),
			CatalogNamespace: i.Namespace, CatalogItemID: i.Item, IsIncompleteInstall: !i.Completa,
		}
		nuvem := ""
		if c, ok := cat.Items[i.Item]; ok {
			if dlc := string(c.Item.MainGameItem); dlc != "" && dlc != "null" {
				continue
			}
			if c.Item.Title != "" {
				item.DisplayName = c.Item.Title
			}
			for _, g := range c.Item.Categories {
				item.AppCategories = append(item.AppCategories, g.Path)
			}
			// A Epic lista a pasta de save só dos jogos que ela guarda na nuvem.
			if c.Item.CustomAttributes["CloudSaveFolder"].Value != "" {
				nuvem = "sim"
			} else if len(c.Item.CustomAttributes) > 0 {
				nuvem = "nao"
			}
		}
		if j, ok := item.jogo(); ok {
			j.Nuvem = nuvem
			jogos = append(jogos, j)
		}
	}
	ordenar(jogos)
	return jogos, nil
}
