package core

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
)

type Head struct {
	Snapshot    string `json:"snapshot"`
	IndexDigest string `json:"index_digest"`
	Device      string `json:"device"`
}

func ReadHead(dir string) (*Head, error) {
	b, err := os.ReadFile(filepath.Join(dir, "head.json"))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var v struct {
		Snapshot    *string `json:"snapshot"`
		IndexDigest *string `json:"index_digest"`
		Device      *string `json:"device"`
	}
	if err := json.Unmarshal(b, &v); err != nil {
		return nil, err
	}
	if v.Snapshot == nil || v.IndexDigest == nil || v.Device == nil {
		return nil, errors.New("head inválido")
	}
	return &Head{*v.Snapshot, *v.IndexDigest, *v.Device}, nil
}

// headCopies acha as cópias de conflito do head.json que o serviço de nuvem cria quando dois PCs
// gravam sem se ver (ex.: head-PC-SALA.json no OneDrive, head.sync-conflict-….json no Syncthing).
// Só devolve as que apontam para a versão digest.
func headCopies(dir, digest string) []string {
	var out []string
	for path, head := range allHeadCopies(dir) {
		if head.IndexDigest == digest {
			out = append(out, path)
		}
	}
	return out
}

func allHeadCopies(dir string) map[string]Head {
	out := map[string]Head{}
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		name := strings.ToLower(entry.Name())
		if entry.IsDir() || name == "head.json" || !strings.HasPrefix(name, "head") || !strings.HasSuffix(name, ".json") {
			continue
		}
		path := filepath.Join(dir, entry.Name())
		var head Head
		if b, err := os.ReadFile(path); err == nil && json.Unmarshal(b, &head) == nil && head.Snapshot != "" {
			out[path] = head
		}
	}
	return out
}
func safeKey(key string) bool {
	if key == "" || strings.HasPrefix(key, "/") || (runtime.GOOS == "windows" && strings.Contains(key, `\`)) {
		return false
	}
	for _, part := range strings.Split(key, "/") {
		if part == "" || part == "." || part == ".." || (runtime.GOOS == "windows" && strings.Contains(part, ":")) {
			return false
		}
	}
	return true
}
func copyFile(src, dst string) error {
	return retryFile(func() error { return copyFileOnce(src, dst) })
}

func copyFileOnce(src, dst string) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	closeErr := out.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	// Alguns jogos ordenam os saves pela data do arquivo. Perder a data não invalida a cópia.
	if info, err := in.Stat(); err == nil {
		_ = os.Chtimes(dst, info.ModTime(), info.ModTime())
	}
	return nil
}
func CreateSnapshot(dir string, roots []Root, id, device string, expected *Index) (*Head, error) {
	return createSnapshot(dir, roots, id, device, expected, copyFile)
}

func createSnapshot(dir string, roots []Root, id, device string, expected *Index, copyFn func(string, string) error) (*Head, error) {
	if !safeKey(id) || strings.Contains(id, "/") {
		return nil, errors.New("identificador de snapshot inválido")
	}
	idx, err := ScanRoots(roots)
	if err != nil {
		return nil, err
	}
	if expected != nil && idx.Digest() != expected.Digest() {
		return nil, errors.New("os arquivos de save mudaram durante a sincronização")
	}
	snapshots := filepath.Join(dir, "snapshots")
	if err := os.MkdirAll(snapshots, 0755); err != nil {
		return nil, err
	}
	snap := filepath.Join(snapshots, id)
	if err := os.Mkdir(snap, 0755); err != nil {
		return nil, err
	}
	files := filepath.Join(snap, "files")
	if err := os.Mkdir(files, 0755); err != nil {
		return nil, err
	}
	for key := range idx.Files {
		if !safeKey(key) {
			return nil, fmt.Errorf("caminho inválido: %s", key)
		}
		src, ok := Locate(roots, key)
		if !ok {
			return nil, fmt.Errorf("origem ausente: %s", key)
		}
		if err := copyFn(src, filepath.Join(files, filepath.FromSlash(key))); err != nil {
			return nil, err
		}
	}
	b, err := json.MarshalIndent(idx, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(snap, "index.json"), b, 0644); err != nil {
		return nil, err
	}
	if _, err := VerifySnapshot(snap); err != nil {
		return nil, err
	}
	head := &Head{id, idx.Digest(), device}
	b, err = json.MarshalIndent(head, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := writeFileAtomic(filepath.Join(dir, "head.json"), b); err != nil {
		return nil, err
	}
	return head, nil
}
func VerifySnapshot(snap string) (Index, error) {
	b, err := os.ReadFile(filepath.Join(snap, "index.json"))
	if err != nil {
		return Index{}, err
	}
	var raw struct {
		Files *map[string]struct {
			Size   *uint64 `json:"size"`
			SHA256 *string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return Index{}, err
	}
	if raw.Files == nil {
		return Index{}, errors.New("índice inválido")
	}
	idx := Index{Files: map[string]IndexEntry{}}
	for key, entry := range *raw.Files {
		if !safeKey(key) || entry.Size == nil || entry.SHA256 == nil {
			return Index{}, fmt.Errorf("entrada inválida: %s", key)
		}
		want := IndexEntry{*entry.Size, *entry.SHA256}
		got, err := HashFile(filepath.Join(snap, "files", filepath.FromSlash(key)))
		if err != nil {
			return Index{}, err
		}
		if got != want {
			return Index{}, fmt.Errorf("o arquivo %s não confere com o hash do índice", key)
		}
		idx.Files[key] = want
	}
	return idx, nil
}
func RestoreSnapshot(snap string, roots []Root, backup string) error {
	return restoreSnapshot(snap, roots, backup, copyFile)
}

func restoreSnapshot(snap string, roots []Root, backup string, copyFn func(string, string) error) error {
	idx, err := VerifySnapshot(snap)
	if err != nil {
		return err
	}
	current, err := ScanRoots(roots)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(backup), 0755); err != nil {
		return err
	}
	if err := os.Mkdir(backup, 0755); err != nil {
		return err
	}
	keys := func(i Index) []string {
		k := make([]string, 0, len(i.Files))
		for s := range i.Files {
			k = append(k, s)
		}
		sort.Strings(k)
		return k
	}
	for _, key := range keys(current) {
		if !safeKey(key) {
			return fmt.Errorf("caminho inválido: %s", key)
		}
		src, ok := Locate(roots, key)
		if !ok {
			return errors.New("origem ausente")
		}
		if err := copyFn(src, filepath.Join(backup, filepath.FromSlash(key))); err != nil {
			return err
		}
	}
	for _, key := range keys(current) {
		if _, ok := idx.Files[key]; !ok {
			dst, _ := Locate(roots, key)
			if err := os.Remove(dst); err != nil {
				return err
			}
		}
	}
	for _, key := range keys(idx) {
		dst, ok := Locate(roots, key)
		if !ok {
			continue
		}
		if err := copyFn(filepath.Join(snap, "files", filepath.FromSlash(key)), dst); err != nil {
			return err
		}
	}
	return nil
}

// ListSnapshots omite snapshots incompletos e prioriza o head, seguido do instante e da sequência.
func ListSnapshots(dir string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Join(dir, "snapshots"))
	if errors.Is(err, os.ErrNotExist) {
		return []string{}, nil
	}
	if err != nil {
		return nil, err
	}
	ids := []string{}
	for _, entry := range entries {
		info, err := os.Stat(filepath.Join(dir, "snapshots", entry.Name(), "index.json"))
		if err == nil && info.Mode().IsRegular() {
			ids = append(ids, entry.Name())
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
	}
	head, err := ReadHead(dir)
	if err != nil {
		return nil, err
	}
	parse := func(id string) (uint64, uint64) {
		ts, err := strconv.ParseUint(strings.SplitN(id, "_", 2)[0], 10, 64)
		if err != nil {
			ts = 0
		}
		var seq uint64
		if pos := strings.LastIndex(id, "~sgs-"); pos >= 0 {
			seq, err = strconv.ParseUint(id[pos+5:], 10, 64)
			if err != nil {
				seq = 0
			}
		}
		return ts, seq
	}
	sort.SliceStable(ids, func(i, j int) bool {
		ih, jh := head != nil && ids[i] == head.Snapshot, head != nil && ids[j] == head.Snapshot
		if ih != jh {
			return ih
		}
		a, b := parse(ids[i])
		c, d := parse(ids[j])
		if a != c {
			return a > c
		}
		return b > d
	})
	return ids, nil
}

// PruneSnapshots apaga as versões mais antigas e mantém as keep primeiras da lista. Nunca apaga a
// versão atual nem uma apontada por cópia de conflito do head.json, que o usuário ainda vai resolver.
// As versões que o usuário guardou também ficam e não contam no limite.
func PruneSnapshots(dir string, keep int) ([]string, error) {
	ids, err := ListSnapshots(dir)
	if err != nil {
		return nil, err
	}
	if keep < 1 {
		keep = 1
	}
	removed := []string{}
	if keep >= len(ids) {
		return removed, nil
	}
	head, err := ReadHead(dir)
	if err != nil {
		return nil, err
	}
	inUse := map[string]bool{}
	if head != nil {
		inUse[head.Snapshot] = true
	}
	for _, c := range allHeadCopies(dir) {
		inUse[c.Snapshot] = true
	}
	// Lê todas as notas antes de apagar: sem saber se uma versão foi guardada, nada é apagado.
	recent, old := 0, []string{}
	for _, id := range ids {
		note, err := ReadNote(dir, id)
		if err != nil {
			return removed, err
		}
		if note.Kept {
			continue
		}
		if recent++; recent > keep && !inUse[id] {
			old = append(old, id)
		}
	}
	for _, id := range old {
		if err := os.RemoveAll(filepath.Join(dir, "snapshots", id)); err != nil {
			return removed, err
		}
		removed = append(removed, id)
		if note, err := notePath(dir, id); err == nil {
			_ = os.Remove(note)
		}
	}
	return removed, nil
}
