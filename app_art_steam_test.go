package main

import (
	"os"
	"path/filepath"
	"testing"

	"sync-game-save/internal/library"
)

func TestArteVemDaSteamDestePCESemInternet(t *testing.T) {
	raiz, _ := steamDeTeste(t)
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	id, err := (App{}).AdicionarJogo(library.NewGame{Name: "Jogo Demo", Exe: "x", Store: &library.Store{Name: "steam", ID: "10", Cloud: "loja"}})
	if err != nil {
		t.Fatal(err)
	}
	cache := filepath.Join(raiz, "appcache", "librarycache", "10")
	escrever(t, filepath.Join(cache, "abc", "library_capsule.jpg"), "\xFF\xD8\xFFcapa")
	escrever(t, filepath.Join(cache, "library_hero.jpg"), "\xFF\xD8\xFFfundo")
	for tipo, quer := range map[string]string{"cover": "\xFF\xD8\xFFcapa", "hero": "\xFF\xD8\xFFfundo"} {
		p, err := (App{}).ArteDoJogo(id, tipo)
		if err != nil || p == nil {
			t.Fatal(tipo, p, err)
		}
		if b, _ := os.ReadFile(*p); string(b) != quer {
			t.Fatalf("%s: %q", tipo, b)
		}
	}
}

func TestFichaTrazOEnderecoNovoDaArteEOJogoDaDemo(t *testing.T) {
	f, ok := lerFichas([]byte(`{"response":{"store_items":[{"id":7,"success":1,"related_items":{"parent_appid":5},"assets":{"asset_url_format":"steam/apps/7/${FILENAME}?t=1","library_hero":"abc/library_hero.jpg","last_modified":1}}]}}`))
	if !ok || f[7] == nil || f[7].Pai != 5 || f[7].Artes["library_hero"] != "https://shared.steamstatic.com/store_item_assets/steam/apps/7/abc/library_hero.jpg?t=1" {
		t.Fatalf("%+v", f[7])
	}
	if _, ok := lerFichas([]byte(`<html>`)); ok {
		t.Fatal("aceitou uma página de erro")
	}
}
