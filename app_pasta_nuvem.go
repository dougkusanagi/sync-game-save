package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

func chavePastaNuvem(id int64) string { return fmt.Sprintf("sync_folder:%d", id) }

// pastaNaNuvem devolve o nome da pasta do jogo dentro de SyncGameSave/games. Ela nasce do nome do
// jogo e não muda quando o jogo é renomeado: as versões guardadas e os outros PCs dependem dela.
func pastaNaNuvem(lib *library.Library, game library.Game) (string, error) {
	fixa, err := lib.Setting(chavePastaNuvem(game.ID))
	if err != nil {
		return "", err
	}
	if fixa != nil && *fixa != "" {
		return *fixa, nil
	}
	return core.SafeName(game.Name), nil
}

// conferirPastaLivre impede que dois jogos usem a mesma pasta e misturem os saves.
func conferirPastaLivre(lib *library.Library, id int64, pasta string) error {
	if pasta == "" {
		return errors.New("O nome do jogo precisa ter pelo menos uma letra ou um número.")
	}
	jogos, err := lib.List()
	if err != nil {
		return err
	}
	for _, g := range jogos {
		usada, err := pastaNaNuvem(lib, g)
		if err != nil {
			return err
		}
		// Mesmo nome é recusado pela biblioteca, com uma mensagem própria.
		if g.ID != id && strings.EqualFold(usada, pasta) && !strings.EqualFold(g.Name, pasta) {
			return fmt.Errorf("O jogo \"%s\" já guarda os saves na pasta \"%s\". Escolha outro nome.", g.Name, usada)
		}
	}
	return nil
}

// prepararRenomeacao mantém o jogo na pasta da nuvem que já tem as versões dele. Se o jogo
// ainda não tem pasta lá, passa a usar a do nome novo (ex.: o usuário igualou o nome ao do outro PC).
func prepararRenomeacao(lib *library.Library, anterior library.Game, nome string) error {
	nova := core.SafeName(nome)
	atual, err := pastaNaNuvem(lib, anterior)
	if err != nil {
		return err
	}
	if strings.TrimSpace(nome) == anterior.Name || strings.EqualFold(nova, atual) {
		return nil
	}
	syncDir, err := lib.Setting("sync_dir")
	if err != nil {
		return err
	}
	fixar := atual
	if syncDir != nil {
		jogos := filepath.Join(*syncDir, "SyncGameSave", "games")
		_, semJogos := os.Stat(jogos)
		_, semAtual := os.Stat(filepath.Join(jogos, atual))
		if semJogos == nil && errors.Is(semAtual, os.ErrNotExist) {
			fixar = nova
		}
	}
	if err := conferirPastaLivre(lib, anterior.ID, fixar); err != nil {
		return err
	}
	return lib.SetSetting(chavePastaNuvem(anterior.ID), fixar)
}
