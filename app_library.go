package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync"
	"time"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

func (App) ListarJogos() ([]library.Game, error) {
	lib, err := library.Open(filepath.Join(pastaDados(), "library.db"))
	if err != nil {
		return nil, err
	}
	defer lib.Close()
	jogos, err := listarComTempoTotal(pastaDados(), lib)
	if err != nil {
		return nil, err
	}
	comUsoDaLoja(jogos)
	return jogos, nil
}

func (App) AdicionarJogo(jogo library.NewGame) (int64, error) {
	if err := conferirLoja(jogo.Store); err != nil {
		return 0, err
	}
	operacoesBiblioteca.Lock()
	defer operacoesBiblioteca.Unlock()
	lib, err := library.Open(filepath.Join(pastaDados(), "library.db"))
	if err != nil {
		return 0, err
	}
	defer lib.Close()
	if err := conferirPastaLivre(lib, 0, core.SafeName(jogo.Name)); err != nil {
		return 0, err
	}
	return lib.AddGame(jogo, time.Now().Unix())
}

var operacoesBiblioteca sync.Mutex

func (App) EditarJogo(id int64, jogo library.NewGame) error {
	if err := conferirLoja(jogo.Store); err != nil {
		return err
	}
	operacoesBiblioteca.Lock()
	defer operacoesBiblioteca.Unlock()
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	anterior, err := lib.Get(id)
	if err != nil {
		return err
	}
	if err := prepararRenomeacao(lib, anterior, jogo.Name); err != nil {
		return err
	}
	changed := !slices.Equal(anterior.SavePaths, jogo.SavePaths)
	if !changed {
		return lib.UpdateGame(id, jogo)
	}
	// Renomear a base antes de alterar o banco evita usá-la após uma interrupção.
	base := filepath.Join(pastaDados(), "state", strconv.FormatInt(id, 10), "base.json")
	var backup string
	if _, err := os.Stat(base); err == nil {
		temp, err := os.CreateTemp(filepath.Dir(base), ".base-anterior-*")
		if err != nil {
			return fmt.Errorf("Não consegui atualizar o estado de sincronização: %w", err)
		}
		backup = temp.Name()
		if err := temp.Close(); err != nil {
			os.Remove(backup)
			return err
		}
		if err := os.Remove(backup); err != nil {
			return err
		}
		if err := os.Rename(base, backup); err != nil {
			return fmt.Errorf("Não consegui atualizar o estado de sincronização: %w", err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("Não consegui verificar o estado de sincronização: %w", err)
	}
	if err := lib.UpdateGameReset(id, jogo, true); err != nil {
		if backup != "" {
			if restoreErr := os.Rename(backup, base); restoreErr != nil {
				return errors.Join(err, fmt.Errorf("Não consegui recuperar o estado anterior em %s: %w", backup, restoreErr))
			}
		}
		return err
	}
	if backup != "" {
		_ = os.Remove(backup)
	}
	return nil
}

func (App) RemoverJogo(id int64) error {
	fim, err := iniciarOperacao(id)
	if err != nil {
		return err
	}
	defer fim()
	operacoesBiblioteca.Lock()
	defer operacoesBiblioteca.Unlock()
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	// Antes e depois: leva ao perfil o tempo deste jogo e solta o ID, que o SQLite pode reusar.
	conciliarPerfil(pastaDados(), lib)
	defer conciliarPerfil(pastaDados(), lib)
	if err := lib.RemoveGame(id); err != nil {
		return err
	}
	_ = lib.SetSetting(fmt.Sprintf("steam_appid:%d", id), "")
	_ = lib.SetSetting(chavePastaNuvem(id), "")
	// O SQLite pode reusar o ID: o próximo jogo não pode herdar a base nem os avisos deste. Os
	// backups ficam, porque podem ser a única cópia de um save.
	estado := filepath.Join(pastaDados(), "state", strconv.FormatInt(id, 10))
	_ = os.Remove(filepath.Join(estado, "base.json"))
	_ = os.RemoveAll(filepath.Join(estado, "journal"))
	for _, suffix := range []string{".jpg", "-hero.jpg", "-logo.png", "-cover.jpg"} {
		_ = os.Remove(filepath.Join(pastaDados(), "art", strconv.FormatInt(id, 10)+suffix))
	}
	return nil
}
