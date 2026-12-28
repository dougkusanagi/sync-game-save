package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"sync"

	"sync-game-save/internal/library"
	"sync-game-save/internal/lojas"
)

// comUsoDaLoja completa os jogos da Steam com a última partida e o tempo que ela mostra.
func comUsoDaLoja(jogos []library.Game) {
	_, conta := contaSteamLocal()
	uso := lojas.UsoSteam(raizSteam(), conta)
	for i := range jogos {
		if jogos[i].Store == nil || jogos[i].Store.Name != lojas.Steam {
			continue
		}
		u := uso[jogos[i].Store.ID]
		if u.UltimaVez > 0 {
			jogos[i].StorePlayedAt = &u.UltimaVez
		}
		jogos[i].StorePlaySecs = u.Segundos
	}
}

// Instalacao diz quanto um jogo ocupa e quando foi instalado neste PC. Falta o que não deu para saber.
type Instalacao struct {
	ID          int64 `json:"id"`
	Bytes       int64 `json:"bytes"`
	InstaladoEm int64 `json:"instalado_em"`
}

// tamanhos evita ler de novo pastas inteiras na mesma execução do app.
var tamanhos = struct {
	sync.Mutex
	lidos map[string]int64
}{lidos: map[string]int64{}}

func tamanhoDaPasta(pasta string) int64 {
	tamanhos.Lock()
	defer tamanhos.Unlock()
	if n, ok := tamanhos.lidos[pasta]; ok {
		return n
	}
	var total int64
	_ = filepath.WalkDir(pasta, func(_ string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if info, err := d.Info(); err == nil && info.Mode().IsRegular() {
			total += info.Size()
		}
		return nil
	})
	tamanhos.lidos[pasta] = total
	return total
}

// Instalacoes lista o tamanho e a data de instalação dos jogos da biblioteca. A Steam informa o tamanho;
// nos demais, o app soma os arquivos, o que pode demorar num disco lento.
func (App) Instalacoes() ([]Instalacao, error) {
	lib, err := abrirBiblioteca()
	if err != nil {
		return nil, err
	}
	jogos, err := lib.List()
	lib.Close()
	if err != nil {
		return nil, err
	}
	daSteam := map[string]lojas.Jogo{}
	if raiz := raizSteam(); raiz != "" {
		lista, _ := lojas.JogosSteam(raiz)
		for _, j := range lista {
			daSteam[j.ID] = j
		}
	}
	out := []Instalacao{}
	for _, g := range jogos {
		i := Instalacao{ID: g.ID}
		pasta := ""
		if g.InstallDir != nil {
			pasta = *g.InstallDir
		}
		if g.Store != nil && g.Store.Name == lojas.Steam {
			// O jogo pode ter mudado de disco, ou não estar mais instalado.
			pasta, i.Bytes = daSteam[g.Store.ID].Pasta, daSteam[g.Store.ID].Tamanho
		}
		info, err := os.Stat(pasta)
		if pasta == "" || err != nil || !info.IsDir() {
			continue
		}
		i.InstaladoEm = criadoEm(info)
		if i.Bytes == 0 {
			i.Bytes = tamanhoDaPasta(pasta)
		}
		out = append(out, i)
	}
	return out, nil
}
