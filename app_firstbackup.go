package main

import (
	"errors"
	"path/filepath"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

// ResultadoPrimeiroBackup tem o mesmo formato JSON da versão Rust (campo kind).
type ResultadoPrimeiroBackup struct {
	Kind string  `json:"kind"`
	PC   *string `json:"pc,omitempty"`
}

// PrimeiroBackup faz o primeiro backup do save sem abrir o jogo. Recusa jogo aberto ou em sync,
// não restaura nada e não troca uma versão existente na pasta de sync.
func (App) PrimeiroBackup(id int64) (ResultadoPrimeiroBackup, error) {
	return primeiroBackup(pastaDados(), id)
}

func primeiroBackup(dados string, id int64) (ResultadoPrimeiroBackup, error) {
	fim, err := iniciarOperacao(id)
	if err != nil {
		return ResultadoPrimeiroBackup{Kind: "in_use"}, nil
	}
	defer fim()
	return primeiroBackupReservado(dados, id)
}

// primeiroBackupReservado é o primeiro backup para quem já reservou o jogo com iniciarOperacao.
func primeiroBackupReservado(dados string, id int64) (ResultadoPrimeiroBackup, error) {
	game, eng, err := engineDoId(dados, id)
	if err != nil {
		return ResultadoPrimeiroBackup{}, err
	}
	if jogoAberto(game) {
		return ResultadoPrimeiroBackup{Kind: "in_use"}, nil
	}
	soltar, err := core.GuardGame(eng.GameDir)
	if errors.Is(err, core.ErrGameBusy) {
		return ResultadoPrimeiroBackup{Kind: "in_use"}, nil
	}
	if err != nil {
		return ResultadoPrimeiroBackup{}, err
	}
	defer soltar()
	jdir := filepath.Join(eng.StateDir, "journal")
	if err := core.JournalBegin(jdir, game.Name, "primeiro-backup", eng.Now); err != nil {
		return ResultadoPrimeiroBackup{}, err
	}
	resultado, errBackup := eng.FirstBackup()
	if err := core.JournalEnd(jdir, game.Name); err != nil {
		return ResultadoPrimeiroBackup{}, err
	}
	if errBackup != nil {
		return ResultadoPrimeiroBackup{}, errBackup
	}
	if resultado.Status == core.FirstBackupCreated {
		anotarTempoDeJogo(dados, id, eng)
	}
	var out ResultadoPrimeiroBackup
	switch resultado.Status {
	case core.FirstBackupCreated:
		out.Kind = "created"
	case core.FirstBackupAlreadySynced:
		out.Kind = "already_synced"
	case core.FirstBackupNothing:
		out.Kind = "nothing_to_backup"
	case core.FirstBackupNeedsDecision:
		out.Kind = "needs_decision"
	case core.FirstBackupLockedByOther:
		out.Kind, out.PC = "locked", &resultado.Device
	default:
		out.Kind = "in_use"
	}
	if resultado.Status == core.FirstBackupCreated || resultado.Status == core.FirstBackupAlreadySynced {
		digest := ""
		if idx, err := core.ScanRoots(eng.Roots); err == nil {
			digest = idx.Digest()
		}
		lib, err := library.Open(filepath.Join(dados, "library.db"))
		if err != nil {
			return ResultadoPrimeiroBackup{}, err
		}
		defer lib.Close()
		if err := lib.RecordSync(id, digest, int64(agora())); err != nil {
			return ResultadoPrimeiroBackup{}, err
		}
		if manter, err := versoesAManter(lib); err == nil && resultado.Status == core.FirstBackupCreated {
			limparVersoesAntigas(dados, id, eng.GameDir, manter)
		}
	}
	// A loja é que traz o progresso do outro PC; aqui não há o que o usuário escolher.
	if out.Kind == "needs_decision" && game.Store != nil && game.Store.Cloud == library.CloudStore {
		out.Kind = "store_decides"
	}
	return out, nil
}
