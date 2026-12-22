package main

import (
	"errors"
	"slices"
	"strconv"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

// opcoesManter são as quantidades aceitas; 0 guarda todas as versões (o padrão).
var opcoesManter = []int{0, 10, 20, 50}

// versoesAManter lê quantas versões guardar por jogo. Um valor desconhecido guarda todas.
func versoesAManter(lib *library.Library) (int, error) {
	v, err := lib.Setting("keep_versions")
	if err != nil || v == nil {
		return 0, err
	}
	n, err := strconv.Atoi(*v)
	if err != nil || !slices.Contains(opcoesManter, n) {
		return 0, nil
	}
	return n, nil
}

// DefinirManterVersoes escolhe quantas versões ficam na pasta de sincronização. A limpeza de cada
// jogo só acontece depois do próximo envio dele.
func (App) DefinirManterVersoes(n int) error {
	if !slices.Contains(opcoesManter, n) {
		return errors.New("Escolha uma das quantidades da lista.")
	}
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	return lib.SetSetting("keep_versions", strconv.Itoa(n))
}

// limparVersoesAntigas roda depois de um envio concluído. Uma falha não afeta o save: só vai ao registro.
func limparVersoesAntigas(dados string, id int64, gameDir string, manter int) {
	if manter == 0 {
		return
	}
	apagadas, err := core.PruneSnapshots(gameDir, manter)
	if len(apagadas) > 0 {
		registrar(dados, "INFO", "jogo %d: %d versões antigas apagadas (limite: %d)", id, len(apagadas), manter)
	}
	if err != nil {
		registrar(dados, "ERRO", "jogo %d: não consegui apagar versões antigas: %v", id, err)
	}
}
