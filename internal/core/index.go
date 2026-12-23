package core

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type IndexEntry struct {
	Size   uint64 `json:"size"`
	SHA256 string `json:"sha256"`
}
type Index struct {
	Files map[string]IndexEntry `json:"files"`
}
type Root struct{ Label, Path string }

func (i Index) Digest() string {
	keys := make([]string, 0, len(i.Files))
	for k := range i.Files {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	h := sha256.New()
	for _, k := range keys {
		e := i.Files[k]
		fmt.Fprintf(h, "%s\x00%d\x00%s\n", k, e.Size, e.SHA256)
	}
	return hex.EncodeToString(h.Sum(nil))
}
func HashFile(path string) (IndexEntry, error) {
	var b []byte
	err := retryFile(func() error { var err error; b, err = os.ReadFile(path); return err })
	if err != nil {
		return IndexEntry{}, err
	}
	sum := sha256.Sum256(b)
	return IndexEntry{uint64(len(b)), hex.EncodeToString(sum[:])}, nil
}
func Scan(root string) (Index, error) {
	return scan(root, func(path string, _ os.FileInfo) (IndexEntry, error) { return HashFile(path) })
}

type readEntry func(path string, info os.FileInfo) (IndexEntry, error)

func scan(root string, read readEntry) (Index, error) {
	idx := Index{Files: make(map[string]IndexEntry)}
	info, err := os.Stat(root)
	if os.IsNotExist(err) {
		return idx, nil
	}
	if err != nil {
		return idx, err
	}
	if !info.IsDir() {
		entry, err := read(root, info)
		if err != nil {
			return idx, err
		}
		idx.Files[filepath.Base(root)] = entry
		return idx, nil
	}
	var walk func(string, []os.FileInfo) error
	walk = func(dir string, parents []os.FileInfo) error {
		info, err := os.Stat(dir)
		if err != nil {
			return err
		}
		for _, parent := range parents {
			if os.SameFile(parent, info) {
				return fmt.Errorf("ciclo em pasta simbólica: %s", dir)
			}
		}
		parents = append(parents, info)
		items, err := os.ReadDir(dir)
		if err != nil {
			return err
		}
		for _, item := range items {
			path := filepath.Join(dir, item.Name())
			info, err := os.Stat(path)
			if err != nil {
				return err
			}
			if info.IsDir() {
				if err := walk(path, parents); err != nil {
					return err
				}
				continue
			}
			rel, err := filepath.Rel(root, path)
			if err != nil {
				return err
			}
			entry, err := read(path, info)
			if err != nil {
				return err
			}
			idx.Files[filepath.ToSlash(rel)] = entry
		}
		return nil
	}
	err = walk(root, nil)
	return idx, err
}
func Prefix(label string) string {
	return strings.Trim(strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"|?*\`, r) {
			return -1
		}
		return r
	}, label), "/")
}
func ScanRoots(roots []Root) (Index, error) {
	return scanRoots(roots, func(path string, _ os.FileInfo) (IndexEntry, error) { return HashFile(path) })
}

// Fingerprint resume nomes, tamanhos e datas dos saves sem ler o conteúdo. Serve para saber se vale a
// pena calcular os hashes de novo; nunca decide o que sincronizar.
func Fingerprint(roots []Root) (string, error) {
	idx, err := scanRoots(roots, func(_ string, info os.FileInfo) (IndexEntry, error) {
		return IndexEntry{uint64(info.Size()), info.ModTime().UTC().Format(time.RFC3339Nano)}, nil
	})
	if err != nil {
		return "", err
	}
	return idx.Digest(), nil
}

func scanRoots(roots []Root, read readEntry) (Index, error) {
	all := Index{Files: make(map[string]IndexEntry)}
	for _, root := range roots {
		idx, err := scan(root.Path, read)
		if err != nil {
			return Index{}, err
		}
		pre := Prefix(root.Label)
		fileRoot := false
		if info, statErr := os.Stat(root.Path); statErr == nil && !info.IsDir() {
			fileRoot = true
		}
		for rel, entry := range idx.Files {
			if pre != "" {
				if fileRoot && filepath.Base(pre) == rel {
					rel = pre
				} else {
					rel = pre + "/" + rel
				}
			}
			all.Files[rel] = entry
		}
	}
	return all, nil
}
func Locate(roots []Root, key string) (string, bool) {
	best := -1
	var result string
	for _, root := range roots {
		pre := Prefix(root.Label)
		// Caminho de arquivo individual (ex.: <winAppData>/Jogo/save.dat -> chave winAppData/Jogo/save.dat).
		if pre != "" && key == pre {
			if len(pre) >= best {
				best = len(pre)
				result = root.Path
			}
			continue
		}
		rel := key
		if pre != "" {
			var ok bool
			rel, ok = strings.CutPrefix(key, pre+"/")
			if !ok {
				continue
			}
		} else if key == filepath.Base(root.Path) {
			if info, err := os.Stat(root.Path); (err == nil && !info.IsDir()) || (os.IsNotExist(err) && filepath.Ext(root.Path) != "") {
				if 0 >= best {
					best = 0
					result = root.Path
				}
				continue
			}
		}
		if len(pre) >= best {
			best = len(pre)
			result = filepath.Join(root.Path, filepath.FromSlash(rel))
		}
	}
	return result, best >= 0
}
