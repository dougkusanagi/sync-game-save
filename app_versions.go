package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
)

var errVersaoSumiu = errors.New("Esta versão não foi encontrada. Atualize a lista e tente novamente.")

// engineDoId carrega o jogo e monta o contexto de sincronização dele.
func engineDoId(dados string, id int64) (library.Game, core.Engine, error) {
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return library.Game{}, core.Engine{}, err
	}
	defer lib.Close()
	return engineNaBiblioteca(dados, lib, id)
}

// engineNaBiblioteca é engineDoId com a biblioteca já aberta, para percorrer vários jogos.
func engineNaBiblioteca(dados string, lib *library.Library, id int64) (library.Game, core.Engine, error) {
	game, err := lib.Get(id)
	if err != nil {
		return game, core.Engine{}, err
	}
	syncDir, err := lib.Setting("sync_dir")
	if err != nil {
		return game, core.Engine{}, err
	}
	device, err := lib.Setting("device")
	if err != nil {
		return game, core.Engine{}, err
	}
	nome := nomePCPadrao()
	if device != nil {
		nome = *device
	}
	pasta, err := pastaNaNuvem(lib, game)
	if err != nil {
		return game, core.Engine{}, err
	}
	eng, err := montarEngine(dados, game, pasta, syncDir, nome)
	return game, eng, err
}

// VersaoSave descreve uma versão guardada na pasta de sincronização.
type VersaoSave struct {
	ID       string `json:"id"`
	Arquivos int    `json:"arquivos"`
	Bytes    int64  `json:"bytes"`
	Nome     string `json:"nome"`
	// Guardada fica fora da limpeza das versões antigas.
	Guardada bool `json:"guardada"`
	// TempoSecs é o tempo de jogo quando a versão foi criada. Falta nas versões antigas.
	TempoSecs  *int64 `json:"tempo_secs"`
	IgualLocal bool   `json:"igual_local"`
}

const tamanhoNomeVersao = 60

func (App) Versoes(id int64) ([]VersaoSave, error) {
	_, eng, err := engineDoId(pastaDados(), id)
	if err != nil {
		return nil, err
	}
	ids, err := core.ListSnapshots(eng.GameDir)
	if err != nil {
		return nil, err
	}
	// Sem o save local ainda dá para ver as versões; só falta marcar a igual a ele.
	local, errLocal := core.ScanRoots(eng.Roots)
	var bytesLocais int64
	for _, f := range local.Files {
		bytesLocais += int64(f.Size)
	}
	out := make([]VersaoSave, 0, len(ids))
	for _, v := range ids {
		s := VersaoSave{ID: v}
		// Um detalhe ilegível não esconde a versão: ela ainda pode ser restaurada.
		nota, _ := core.ReadNote(eng.GameDir, v)
		s.Nome, s.Guardada, s.TempoSecs = nota.Name, nota.Kept, nota.PlaytimeSecs
		s.Arquivos, s.Bytes, _ = core.SnapshotSize(eng.GameDir, v)
		// Só lê o índice, que pode estar apenas na nuvem, quando o tamanho já bate.
		if errLocal == nil && s.Arquivos > 0 && s.Arquivos == len(local.Files) && s.Bytes == bytesLocais {
			idx, err := core.SnapshotIndex(eng.GameDir, v)
			s.IgualLocal = err == nil && idx.Digest() == local.Digest()
		}
		out = append(out, s)
	}
	return out, nil
}

// GuardarVersao protege uma versão da limpeza e dá um nome opcional a ela, ou desfaz as duas coisas.
func (App) GuardarVersao(id int64, versao, nome string, guardar bool) error {
	nome = strings.TrimSpace(nome)
	if utf8.RuneCountInString(nome) > tamanhoNomeVersao {
		return fmt.Errorf("Use até %d caracteres no nome da versão.", tamanhoNomeVersao)
	}
	_, eng, err := engineDoId(pastaDados(), id)
	if err != nil {
		return err
	}
	lista, err := core.ListSnapshots(eng.GameDir)
	if err != nil {
		return err
	}
	if !slices.Contains(lista, versao) {
		return errVersaoSumiu
	}
	nota, err := core.ReadNote(eng.GameDir, versao)
	if err != nil {
		return fmt.Errorf("Não consegui ler os dados desta versão: %v", err)
	}
	if !guardar {
		nome = ""
	}
	nota.Name, nota.Kept = nome, guardar
	if err := core.WriteNote(eng.GameDir, versao, nota); err != nil {
		return fmt.Errorf("Não consegui gravar na pasta de sincronização: %v", err)
	}
	return nil
}

// anotarTempoDeJogo registra o tempo de jogo na versão que este PC acabou de criar. É só um detalhe
// para ajudar a escolher: uma falha não afeta o save.
func anotarTempoDeJogo(dados string, id int64, eng core.Engine) {
	err := func() error {
		head, err := core.ReadHead(eng.GameDir)
		if err != nil || head == nil || head.Device != eng.Device {
			return err
		}
		nota, err := core.ReadNote(eng.GameDir, head.Snapshot)
		if err != nil || nota.PlaytimeSecs != nil {
			return err
		}
		lib, err := library.Open(filepath.Join(dados, "library.db"))
		if err != nil {
			return err
		}
		defer lib.Close()
		game, err := lib.Get(id)
		if err != nil || game.PlaytimeSecs == 0 {
			return err
		}
		nota.PlaytimeSecs = &game.PlaytimeSecs
		return core.WriteNote(eng.GameDir, head.Snapshot, nota)
	}()
	if err != nil {
		registrar(dados, "ERRO", "jogo %d: não consegui anotar o tempo de jogo na versão: %v", id, err)
	}
}

// AbrirBackups abre a pasta com as cópias do save deste PC feitas antes de cada restauração.
func (App) AbrirBackups(id int64) error {
	pasta := filepath.Join(pastaDados(), "state", strconv.FormatInt(id, 10), "backups")
	if err := os.MkdirAll(pasta, 0o755); err != nil {
		return fmt.Errorf("Não consegui criar a pasta dos backups (%s): %v", pasta, err)
	}
	return abrirPasta(pasta)
}

// RestaurarVersao restaura uma versão. O save atual vai antes para a pasta de backups,
// cujo caminho é devolvido.
func (App) RestaurarVersao(id int64, versao string) (string, error) {
	fim, err := iniciarOperacao(id)
	if err != nil {
		return "", err
	}
	defer fim()
	dados := pastaDados()
	game, eng, err := engineDoId(dados, id)
	if err != nil {
		return "", err
	}
	if jogoAberto(game) {
		return "", errors.New("Feche o jogo e aguarde a sincronização antes de restaurar uma versão.")
	}
	soltar, err := core.GuardGame(eng.GameDir)
	if err != nil {
		return "", err
	}
	defer soltar()
	status, lock, err := core.LockState(eng.GameDir, eng.Device, eng.Now)
	if err != nil {
		return "", err
	}
	if status == core.LockHeldByOther {
		return "", fmt.Errorf("O jogo parece estar aberto em %s. Feche-o antes de restaurar.", lock.Device)
	}
	lista, err := core.ListSnapshots(eng.GameDir)
	if err != nil {
		return "", err
	}
	if !slices.Contains(lista, versao) {
		return "", errVersaoSumiu
	}
	snap := filepath.Join(eng.GameDir, "snapshots", versao)
	backup := filepath.Join(eng.StateDir, "backups", strconv.FormatUint(eng.Now, 10)+"_restaurar")
	jdir := filepath.Join(eng.StateDir, "journal")
	if err := core.JournalBegin(jdir, game.Name, "restaurar", eng.Now); err != nil {
		return "", err
	}
	if err := core.RestoreSnapshot(snap, eng.Roots, backup); err != nil {
		return "", fmt.Errorf("Não consegui restaurar a versão: %v. Confira as cópias em %s antes de tentar novamente.", err, backup)
	}
	if err := core.JournalEnd(jdir, game.Name); err != nil {
		return "", err
	}
	return backup, nil
}
