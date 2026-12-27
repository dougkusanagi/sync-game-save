package catalog

import (
	"encoding/binary"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode"

	"sync-game-save/internal/core"
)

// Uma pasta de save maior que isto deve ter outra coisa junto: o usuário decide.
const maxSaveSuposto = 200 << 20

// EngineSaves deduz onde o jogo salva pelos arquivos do motor dele, para jogos sem save no catálogo.
// GameMaker, Unity e Unreal usam uma pasta padrão com nomes que ficam gravados na instalação.
func EngineSaves(dir string, env core.Env) []SaveCandidate {
	out := []SaveCandidate{}
	incluir := func(certo bool, raiz string, nomes []string, fim string) {
		for i, n := range nomes {
			if nomes[i] = core.SafeName(n); nomes[i] == "" {
				return
			}
		}
		logical := raiz + strings.Join(nomes, "/") + fim
		resolved, ok := core.Resolve(logical, env)
		if !ok {
			return
		}
		for _, c := range out {
			if strings.EqualFold(c.Resolved, resolved) {
				return
			}
		}
		_, err := os.Stat(resolved)
		files, bytes := 0, uint64(0)
		if err == nil {
			files, bytes = statSavePath(resolved)
		}
		out = append(out, SaveCandidate{Logical: logical, Resolved: resolved, Exists: err == nil, Files: files, Bytes: bytes,
			Selected: bytes <= maxSaveSuposto && (HasSaveFile(resolved, nil) || certo && err != nil)})
	}
	// A pasta do jogo e até dois níveis abaixo. Só as pastas são lidas: abrir cada arquivo seria lento.
	nivel := []string{dir}
	for range 3 {
		var proximo []string
		for _, pasta := range nivel {
			itens, _ := os.ReadDir(pasta)
			for _, i := range itens {
				p := filepath.Join(pasta, i.Name())
				if !i.IsDir() {
					if strings.EqualFold(i.Name(), "data.win") {
						// A pasta do GameMaker é sempre esta: vale mesmo antes da primeira partida.
						if nome := nomeGameMaker(p); nome != "" {
							incluir(true, "<winLocalAppData>/", []string{nome}, "")
						}
					}
					continue
				}
				if strings.HasSuffix(i.Name(), "_Data") {
					if b, err := os.ReadFile(filepath.Join(p, "app.info")); err == nil {
						if l := strings.Split(strings.ReplaceAll(string(b), "\r", ""), "\n"); len(l) >= 2 {
							incluir(false, "<home>/AppData/LocalLow/", l[:2], "")
						}
						continue
					}
				}
				if _, err := os.Stat(filepath.Join(p, "Content", "Paks")); err == nil {
					incluir(false, "<winLocalAppData>/", []string{i.Name()}, "/Saved/SaveGames")
					continue
				}
				proximo = append(proximo, p)
			}
		}
		nivel = proximo
	}
	return out
}

// nomeGameMaker lê o nome do projeto no começo do data.win (bloco GEN8). É o nome da pasta de save,
// com os sinais trocados por "_" ("REDO!" vira "REDO_").
func nomeGameMaker(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	var h [16 + 44]byte
	if _, err := io.ReadFull(f, h[:]); err != nil || string(h[:4]) != "FORM" || string(h[8:12]) != "GEN8" {
		return ""
	}
	pos := int64(binary.LittleEndian.Uint32(h[16+40:]))
	var n [4]byte
	if _, err := f.ReadAt(n[:], pos-4); pos < 4 || err != nil {
		return ""
	}
	tam := binary.LittleEndian.Uint32(n[:])
	if tam == 0 || tam > 200 {
		return ""
	}
	nome := make([]byte, tam)
	if _, err := f.ReadAt(nome, pos); err != nil {
		return ""
	}
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || strings.ContainsRune("_-. ", r) {
			return r
		}
		return '_'
	}, string(nome))
}

// HasSaveFile diz se há ali algum arquivo que não seja registro do motor ou da loja. Com aceita, só
// contam os arquivos aprovados por ela.
func HasSaveFile(path string, aceita func(os.FileInfo) bool) bool {
	achou := false
	_ = filepath.WalkDir(path, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		nome := strings.ToLower(d.Name())
		if d.IsDir() {
			switch nome {
			case "unity", "crashes", "logs", "cache", "shadercache", "temp":
				if p != path {
					return filepath.SkipDir
				}
			}
			return nil
		}
		if strings.HasSuffix(nome, ".log") || nome == "output_log.txt" || nome == "steam_autocloud.vdf" {
			return nil
		}
		info, err := d.Info()
		if err == nil && (aceita == nil || aceita(info)) {
			achou = true
			return filepath.SkipAll
		}
		return nil
	})
	return achou
}
