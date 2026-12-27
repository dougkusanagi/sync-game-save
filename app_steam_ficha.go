package main

// Ficha pública dos jogos na loja da Steam: endereços das artes e se há Steam Cloud. Não usa chave.

import (
	"encoding/json"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
)

// enderecoFichaSteam é trocado nos testes.
var enderecoFichaSteam = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/"

const (
	artesNovasSteam = "https://shared.steamstatic.com/store_item_assets/"
	// categoriaSteamCloud é o recurso "Steam Cloud" na página da loja.
	categoriaSteamCloud = 23
)

type fichaSteam struct {
	Nuvem bool
	// Pai é o jogo completo de uma demonstração.
	Pai   uint64
	Artes map[string]string
}

var fichas = struct {
	sync.Mutex
	lidas map[uint64]*fichaSteam
}{lidas: map[uint64]*fichaSteam{}}

// fichasSteam lê as fichas de vários jogos. Os que a loja não mostra ficam de fora; sem internet, o
// resultado vem incompleto e a próxima chamada tenta de novo.
func fichasSteam(ids ...uint64) map[uint64]fichaSteam {
	fichas.Lock()
	defer fichas.Unlock()
	var faltam []uint64
	for _, id := range ids {
		if _, ok := fichas.lidas[id]; !ok && id > 0 && !slices.Contains(faltam, id) {
			faltam = append(faltam, id)
		}
	}
	for lote := range slices.Chunk(faltam, 50) {
		corpo, ok := pedirFichas(lote)
		if !ok {
			break
		}
		novas, ok := lerFichas(corpo)
		if !ok {
			break
		}
		for _, id := range lote {
			fichas.lidas[id] = novas[id]
		}
	}
	out := map[uint64]fichaSteam{}
	for _, id := range ids {
		if f := fichas.lidas[id]; f != nil {
			out[id] = *f
		}
	}
	return out
}

func pedirFichas(ids []uint64) ([]byte, bool) {
	type item struct {
		ID uint64 `json:"appid"`
	}
	itens := make([]item, len(ids))
	for i, id := range ids {
		itens[i].ID = id
	}
	pedido, err := json.Marshal(map[string]any{
		"ids":          itens,
		"context":      map[string]string{"language": "english", "country_code": "BR"},
		"data_request": map[string]bool{"include_assets": true},
	})
	if err != nil {
		return nil, false
	}
	resp, err := clienteArte.Get(enderecoFichaSteam + "?input_json=" + url.QueryEscape(string(pedido)))
	if err != nil {
		return nil, false
	}
	return lerCorpo(resp, 4<<20)
}

func lerFichas(corpo []byte) (map[uint64]*fichaSteam, bool) {
	var r struct {
		Response *struct {
			Itens []struct {
				ID         uint64 `json:"id"`
				Sucesso    int    `json:"success"`
				Categorias struct {
					Recursos []int `json:"feature_categoryids"`
				} `json:"categories"`
				Relacionados struct {
					Pai uint64 `json:"parent_appid"`
				} `json:"related_items"`
				Artes map[string]any `json:"assets"`
			} `json:"store_items"`
		} `json:"response"`
	}
	if json.Unmarshal(corpo, &r) != nil || r.Response == nil {
		return nil, false
	}
	out := map[uint64]*fichaSteam{}
	for _, i := range r.Response.Itens {
		if i.Sucesso != 1 {
			continue
		}
		f := &fichaSteam{Nuvem: slices.Contains(i.Categorias.Recursos, categoriaSteamCloud), Pai: i.Relacionados.Pai, Artes: map[string]string{}}
		formato, _ := i.Artes["asset_url_format"].(string)
		for nome, v := range i.Artes {
			if arquivo, ok := v.(string); ok && nome != "asset_url_format" && strings.Contains(formato, "${FILENAME}") {
				f.Artes[nome] = artesNovasSteam + strings.Replace(formato, "${FILENAME}", arquivo, 1)
			}
		}
		out[i.ID] = f
	}
	return out, true
}

// semSteamCloud só responde sim quando a loja mostra o jogo e não indica nuvem.
func semSteamCloud(appid string) bool {
	id, err := strconv.ParseUint(appid, 10, 64)
	if err != nil {
		return false
	}
	f, ok := fichasSteam(id)[id]
	return ok && !f.Nuvem
}
