package main

import (
	"encoding/json"
	"path/filepath"
	"sort"
	"sync"

	"sync-game-save/internal/library"
)

const (
	// Início de cada partida em andamento, por jogo. O que sobra aqui numa nova abertura não terminou pelo app.
	chavePartidasAbertas       = "partidas_abertas"
	chavePartidasInterrompidas = "partidas_interrompidas"
)

// PartidaInterrompida é uma partida que o app não viu terminar: ele foi fechado, ou o PC desligou.
type PartidaInterrompida struct {
	ID     int64  `json:"id"`
	Nome   string `json:"nome"`
	Quando int64  `json:"quando"`
}

var partidasMu sync.Mutex

func lerPartidas(lib *library.Library, chave string) (map[int64]int64, error) {
	p := map[int64]int64{}
	v, err := lib.Setting(chave)
	if err == nil && v != nil && json.Unmarshal([]byte(*v), &p) != nil {
		p = map[int64]int64{}
	}
	return p, err
}

func gravarPartidas(lib *library.Library, chave string, p map[int64]int64) error {
	bruto, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return lib.SetSetting(chave, string(bruto))
}

// marcarPartida anota o começo e o fim de cada partida. Uma falha aqui não pode impedir o jogo.
func marcarPartida(dados string, id int64, aberta bool) {
	partidasMu.Lock()
	defer partidasMu.Unlock()
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return
	}
	defer lib.Close()
	p, err := lerPartidas(lib, chavePartidasAbertas)
	if err != nil {
		return
	}
	_, havia := p[id]
	if havia == aberta {
		return
	}
	if aberta {
		p[id] = int64(agora())
	} else {
		delete(p, id)
	}
	if err := gravarPartidas(lib, chavePartidasAbertas, p); err != nil {
		registrar(dados, "ERRO", "jogo %d: não consegui anotar a partida: %v", id, err)
	}
}

// separarPartidasInterrompidas roda na abertura, antes de qualquer partida nova.
func separarPartidasInterrompidas(dados string) {
	partidasMu.Lock()
	defer partidasMu.Unlock()
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return
	}
	defer lib.Close()
	abertas, err := lerPartidas(lib, chavePartidasAbertas)
	if err != nil || len(abertas) == 0 {
		return
	}
	interrompidas, err := lerPartidas(lib, chavePartidasInterrompidas)
	if err != nil {
		return
	}
	for id, quando := range abertas {
		interrompidas[id] = quando
		registrar(dados, "INFO", "jogo %d: a última partida não terminou pelo app", id)
	}
	// Nesta ordem, uma falha no meio repete o aviso em vez de perdê-lo.
	if gravarPartidas(lib, chavePartidasInterrompidas, interrompidas) == nil {
		_ = gravarPartidas(lib, chavePartidasAbertas, map[int64]int64{})
	}
}

func partidasInterrompidas(lib *library.Library) ([]PartidaInterrompida, error) {
	lista := []PartidaInterrompida{}
	p, err := lerPartidas(lib, chavePartidasInterrompidas)
	if err != nil || len(p) == 0 {
		return lista, err
	}
	jogos, err := lib.List()
	if err != nil {
		return lista, err
	}
	// Um jogo que saiu da biblioteca não aparece mais aqui.
	for _, g := range jogos {
		if quando, ok := p[g.ID]; ok {
			lista = append(lista, PartidaInterrompida{g.ID, g.Name, quando})
		}
	}
	sort.Slice(lista, func(i, j int) bool { return lista[i].Quando > lista[j].Quando })
	return lista, nil
}

// DispensarPartidas apaga o aviso das partidas interrompidas.
func (App) DispensarPartidas() error {
	partidasMu.Lock()
	defer partidasMu.Unlock()
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	return gravarPartidas(lib, chavePartidasInterrompidas, map[int64]int64{})
}
