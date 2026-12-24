package core

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// VersionNote é o que se sabe de uma versão além dos arquivos dela. Fica em notas/<versão>.json, fora
// do snapshot, que nunca muda depois de criado.
type VersionNote struct {
	Name string `json:"name,omitempty"`
	// Kept protege a versão da limpeza das antigas.
	Kept bool `json:"kept,omitempty"`
	// PlaytimeSecs é o tempo de jogo, no PC que criou a versão, naquele momento.
	PlaytimeSecs *int64 `json:"playtime_secs,omitempty"`
}

func notePath(dir, id string) (string, error) {
	if !safeKey(id) || filepath.Base(id) != id {
		return "", errors.New("identificador de versão inválido")
	}
	return filepath.Join(dir, "notas", id+".json"), nil
}

// ReadNote devolve uma nota vazia quando a versão não tem nenhuma.
func ReadNote(dir, id string) (VersionNote, error) {
	var note VersionNote
	path, err := notePath(dir, id)
	if err != nil {
		return note, err
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return note, nil
	}
	if err != nil {
		return note, err
	}
	if err := json.Unmarshal(b, &note); err != nil {
		return note, fmt.Errorf("nota da versão %s inválida: %w", id, err)
	}
	return note, nil
}

func WriteNote(dir, id string, note VersionNote) error {
	path, err := notePath(dir, id)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(note, "", "  ")
	if err != nil {
		return err
	}
	return WriteFileAtomic(path, b)
}

// SnapshotSize soma os arquivos de uma versão sem ler o conteúdo: o serviço de nuvem não precisa
// baixar os que só existem online.
func SnapshotSize(dir, id string) (files int, bytes int64, err error) {
	err = filepath.WalkDir(filepath.Join(dir, "snapshots", id, "files"), func(_ string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		files++
		bytes += info.Size()
		return nil
	})
	return files, bytes, err
}

// SnapshotIndex lê o índice de uma versão, sem conferir os arquivos.
func SnapshotIndex(dir, id string) (Index, error) {
	var idx Index
	b, err := os.ReadFile(filepath.Join(dir, "snapshots", id, "index.json"))
	if err != nil {
		return idx, err
	}
	return idx, json.Unmarshal(b, &idx)
}
