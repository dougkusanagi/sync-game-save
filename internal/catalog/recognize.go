package catalog

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"sync-game-save/internal/core"
)

type Confidence string

const (
	// ConfidenceHigh: o nome da pasta é igual a uma pasta de instalação do catálogo.
	ConfidenceHigh Confidence = "High"
	// ConfidenceLow: achado só pela busca; o usuário deve conferir.
	ConfidenceLow Confidence = "Low"
	// ConfidenceNone: nada no catálogo.
	ConfidenceNone Confidence = "None"
)

type SaveCandidate struct {
	Logical  string `json:"logical"`
	Resolved string `json:"resolved"`
	Exists   bool   `json:"exists"`
	Files    int    `json:"files"`
	Bytes    uint64 `json:"bytes"`
	Selected bool   `json:"selected"`
}

type Recognition struct {
	Name           string          `json:"name"`
	CatalogID      *int64          `json:"catalog_id"`
	Confidence     Confidence      `json:"confidence"`
	Exe            *string         `json:"exe"`
	SaveCandidates []SaveCandidate `json:"save_candidates"`
	HasRegistry    bool            `json:"has_registry"`
	Alternatives   []Hit           `json:"alternatives"`
}

// CleanFolderName tira o que não faz parte do nome: [GOG], (x64), v1.2.3, "_" e ".".
func CleanFolderName(name string) string {
	var out strings.Builder
	depth := 0
	for _, c := range name {
		switch c {
		case '[', '(':
			depth++
		case ']', ')':
			if depth > 0 {
				depth--
			}
		default:
			if depth == 0 {
				if c == '_' {
					c = ' '
				}
				out.WriteRune(c)
			}
		}
	}
	var words []string
	for _, word := range strings.Fields(out.String()) {
		lower := strings.ToLower(word)
		version := len(lower) > 1 && lower[0] == 'v' && strings.Trim(lower[1:], "0123456789.") == ""
		if version || lower == "gog" || lower == "repack" || lower == "portable" {
			continue
		}
		// "Game.v1.2.3": corta na versão colada ao nome.
		for i := 0; i+2 < len(word); i++ {
			if word[i] == '.' && word[i+1] == 'v' && word[i+2] >= '0' && word[i+2] <= '9' {
				word = word[:i]
				break
			}
		}
		words = append(words, strings.ReplaceAll(word, ".", " "))
	}
	return strings.Join(strings.Fields(strings.Join(words, " ")), " ")
}

var badExe = []string{"unins", "setup", "install", "crash", "redist", "vcredist", "dxsetup", "dotnet", "launcherhelper", "updater"}

func isBadExe(file string) bool {
	l := strings.ToLower(file)
	for _, b := range badExe {
		if strings.Contains(l, b) {
			return true
		}
	}
	return false
}

func isExe(path string) bool { return strings.EqualFold(filepath.Ext(path), ".exe") }

// GuessExe devolve o maior .exe da pasta (até 2 níveis), ignorando instaladores e ajudantes.
func GuessExe(dir string) *string {
	var best string
	var size int64 = -1
	var walk func(string, int)
	walk = func(path string, depth int) {
		entries, err := os.ReadDir(path)
		if err != nil {
			return
		}
		for _, e := range entries {
			file := filepath.Join(path, e.Name())
			info, err := os.Stat(file)
			if err != nil {
				continue
			}
			if info.IsDir() {
				if depth < 2 {
					walk(file, depth+1)
				}
				continue
			}
			if isExe(file) && !isBadExe(e.Name()) && info.Size() > size {
				best, size = file, info.Size()
			}
		}
	}
	walk(dir, 0)
	if best == "" {
		return nil
	}
	return &best
}

func statSavePath(path string) (int, uint64) {
	info, err := os.Stat(path)
	if err != nil {
		return 0, 0
	}
	if !info.IsDir() {
		return 1, uint64(max(0, info.Size()))
	}
	entries, err := os.ReadDir(path)
	if err != nil {
		return 0, 0
	}
	totalFiles := 0
	var totalBytes uint64
	for _, e := range entries {
		f, b := statSavePath(filepath.Join(path, e.Name()))
		totalFiles += f
		totalBytes += b
	}
	return totalFiles, totalBytes
}

// ExistingCandidate monta um candidato para um caminho conhecido por outra fonte que não o catálogo.
// Devolve nil se não houver arquivos nele.
func ExistingCandidate(logical string, env core.Env) *SaveCandidate {
	resolved, ok := core.Resolve(logical, env)
	if !ok {
		return nil
	}
	files, bytes := statSavePath(resolved)
	if files == 0 {
		return nil
	}
	return &SaveCandidate{Logical: logical, Resolved: resolved, Exists: true, Files: files, Bytes: bytes, Selected: true}
}

// Small diz se a pasta tem um tamanho plausível para um save escolhido sem o usuário confirmar.
func (c *SaveCandidate) Small() bool { return c != nil && c.Bytes <= maxSaveSuposto }

func hasTag(tags, tag string) bool {
	for _, t := range strings.Split(tags, ",") {
		if t == tag {
			return true
		}
	}
	return false
}

// variantesDaConta troca <storeUserId> pelas duas formas do número da conta da Steam. Só a pasta
// userdata tem forma certa; nas outras, vale a que existir no disco.
func variantesDaConta(path string, env core.Env) []string {
	const conta = "<storeUserId>"
	if !strings.Contains(path, conta) {
		return []string{path}
	}
	if env["steamAccountId"] == "" {
		return nil
	}
	curta := strings.ReplaceAll(path, conta, "<steamAccountId>")
	if strings.Contains(path, "/userdata/"+conta) {
		return []string{curta}
	}
	out := []string{}
	for _, v := range []string{curta, strings.ReplaceAll(path, conta, "<steamId64>")} {
		if p, ok := core.Resolve(v, env); ok {
			if _, err := os.Stat(p); err == nil {
				out = append(out, v)
			}
		}
	}
	return out
}

// saveCandidates lista os caminhos de save do catálogo. store limita às regras de uma loja; vazio
// aceita todas.
func (c *Catalog) saveCandidates(id int64, env core.Env, windows bool, store string) ([]SaveCandidate, error) {
	osName := "linux"
	if windows {
		osName = "windows"
	}
	paths, err := c.SavePaths(id)
	if err != nil {
		return nil, err
	}
	out := []SaveCandidate{}
	seen := map[string]bool{}
	for _, sp := range paths {
		if sp.OS != nil && *sp.OS != osName {
			continue
		}
		if store != "" && sp.Store != nil && *sp.Store != store {
			continue
		}
		save := hasTag(sp.Tags, "save")
		if hasTag(sp.Tags, "config") && !save {
			continue
		}
		// Marcadores que variam por usuário da loja ou curingas não resolvem para um caminho único.
		if strings.Contains(sp.Path, "*") {
			continue
		}
		for _, logical := range variantesDaConta(sp.Path, env) {
			resolved, ok := core.Resolve(logical, env)
			if !ok || seen[logical] {
				continue
			}
			seen[logical] = true
			_, statErr := os.Stat(resolved)
			exists := statErr == nil
			// Pastas de emuladores ou cracks (regra sem tag) que não existem só poluem a lista.
			if !exists && sp.Tags == "" {
				continue
			}
			files := 0
			var bytes uint64
			if exists {
				files, bytes = statSavePath(resolved)
			}
			out = append(out, SaveCandidate{Logical: logical, Resolved: resolved, Exists: exists, Files: files, Bytes: bytes, Selected: save && exists && files > 0})
		}
	}
	// Os que existem primeiro.
	rank := func(c SaveCandidate) int {
		n := 0
		if !c.Selected {
			n += 2
		}
		if !c.Exists {
			n++
		}
		return n
	}
	sort.SliceStable(out, func(i, j int) bool { return rank(out[i]) < rank(out[j]) })
	return out, nil
}

// envComBase devolve uma cópia do ambiente em que <base> é a pasta do jogo.
func envComBase(env core.Env, dir string) core.Env {
	out := core.Env{}
	for k, v := range env {
		out[k] = v
	}
	out["base"] = dir
	return out
}

// exeDoLaunch devolve o executável das regras de launch do catálogo que existe na pasta.
func (c *Catalog) exeDoLaunch(id int64, baseEnv core.Env, windows bool) (*string, error) {
	launches, err := c.LaunchPaths(id)
	if err != nil {
		return nil, err
	}
	for _, l := range launches {
		p, ok := core.Resolve(l, baseEnv)
		if !ok {
			continue
		}
		if info, err := os.Stat(p); err == nil && info.Mode().IsRegular() && (isExe(p) || !windows) {
			return &p, nil
		}
	}
	return nil, nil
}

// RecognizeChoice aplica uma escolha explícita do catálogo à pasta selecionada.
// Devolve nil se o jogo não existe mais no catálogo.
func (c *Catalog) RecognizeChoice(dir string, env core.Env, windows bool, id int64) (*Recognition, error) {
	return c.recognizeChoice(dir, env, windows, id, "")
}

// RecognizeStore reconhece um jogo instalado por uma loja. A loja já diz qual é o jogo: vale o
// número da Steam ou o nome igual, nunca um palpite por semelhança. Sem correspondência, devolve nil.
func (c *Catalog) RecognizeStore(dir string, env core.Env, windows bool, store string, steamID uint64, name string) (*Recognition, error) {
	var hits []Hit
	var err error
	if steamID != 0 {
		hits, err = c.hits("SELECT id, name FROM games WHERE steam_id=? ORDER BY id", int64(steamID))
	} else {
		hits, err = c.hits("SELECT id, name FROM games WHERE name_norm=? ORDER BY id", Normalize(name))
	}
	if err != nil || len(hits) == 0 {
		return nil, err
	}
	return c.recognizeChoice(dir, env, windows, hits[0].ID, store)
}

func (c *Catalog) recognizeChoice(dir string, env core.Env, windows bool, id int64, store string) (*Recognition, error) {
	hit, err := c.Game(id)
	if err != nil || hit == nil {
		return nil, err
	}
	baseEnv := envComBase(env, dir)
	exe, err := c.exeDoLaunch(id, baseEnv, windows)
	if err != nil {
		return nil, err
	}
	if exe == nil {
		exe = GuessExe(dir)
	}
	cleaned := CleanFolderName(filepath.Base(filepath.Clean(dir)))
	name := hit.Name
	if cleaned != "" && strings.Trim(name, "0123456789") == "" {
		name = cleaned
	}
	cands, err := c.saveCandidates(id, baseEnv, windows, store)
	if err != nil {
		return nil, err
	}
	hasReg := false
	if windows {
		if hasReg, err = c.HasRegistrySaves(id); err != nil {
			return nil, err
		}
	}
	return &Recognition{Name: name, CatalogID: &id, Confidence: ConfidenceHigh, Exe: exe, SaveCandidates: cands, HasRegistry: hasReg, Alternatives: []Hit{}}, nil
}

// Recognize reconhece a pasta de um jogo. windows escolhe as regras do Windows; senão, as do Linux.
func (c *Catalog) Recognize(dir string, env core.Env, windows bool) (Recognition, error) {
	folder := filepath.Base(filepath.Clean(dir))
	cleaned := CleanFolderName(folder)
	hits, err := c.ByInstallDir(folder)
	if err != nil {
		return Recognition{}, err
	}
	confidence := ConfidenceHigh
	if len(hits) == 0 && cleaned != "" {
		if hits, err = c.ByInstallDir(cleaned); err != nil {
			return Recognition{}, err
		}
	}
	if len(hits) == 0 {
		if hits, err = c.Search(cleaned, 5); err != nil {
			return Recognition{}, err
		}
		confidence = ConfidenceLow
		if len(hits) == 0 {
			confidence = ConfidenceNone
		}
	}
	baseEnv := envComBase(env, dir)
	// Entre vários jogos com a mesma pasta, prefere o que tem save existente no disco.
	type scored struct {
		score int
		hit   Hit
		cands []SaveCandidate
	}
	var all []scored
	for _, h := range hits {
		cands, err := c.saveCandidates(h.ID, baseEnv, windows, "")
		if err != nil {
			return Recognition{}, err
		}
		score := 0
		for _, cand := range cands {
			if cand.Selected {
				score++
			}
		}
		all = append(all, scored{score, h, cands})
	}
	sort.SliceStable(all, func(i, j int) bool { return all[i].score > all[j].score })

	rec := Recognition{Name: cleaned, Confidence: confidence, SaveCandidates: []SaveCandidate{}, Alternatives: []Hit{}}
	if rec.Name == "" {
		rec.Name = folder
	}
	if len(all) > 0 {
		id := all[0].hit.ID
		rec.Name, rec.CatalogID, rec.SaveCandidates = all[0].hit.Name, &id, all[0].cands
		for _, s := range all[1:] {
			rec.Alternatives = append(rec.Alternatives, s.hit)
		}
	}
	// O catálogo às vezes nomeia o jogo só pelo id da Steam; nesse caso a pasta dá o nome melhor.
	if cleaned != "" && strings.Trim(rec.Name, "0123456789") == "" {
		rec.Name = cleaned
	}
	// Executável: o do launch do catálogo, se existir; senão, o maior .exe.
	if rec.CatalogID != nil {
		exe, err := c.exeDoLaunch(*rec.CatalogID, baseEnv, windows)
		if err != nil {
			return Recognition{}, err
		}
		rec.Exe = exe
		if windows {
			if rec.HasRegistry, err = c.HasRegistrySaves(*rec.CatalogID); err != nil {
				return Recognition{}, err
			}
		}
	}
	if rec.Exe == nil {
		rec.Exe = GuessExe(dir)
	}
	return rec, nil
}

// ScanEntry é uma pasta da varredura. No JSON vira a tupla [caminho, reconhecimento].
type ScanEntry struct {
	Path        string
	Recognition Recognition
}

func (e ScanEntry) MarshalJSON() ([]byte, error) {
	return json.Marshal([]any{e.Path, e.Recognition})
}

// ScanError é uma pasta que não pôde ser examinada. No JSON vira a tupla [caminho, mensagem].
type ScanError struct{ Path, Message string }

func (e ScanError) MarshalJSON() ([]byte, error) { return json.Marshal([]string{e.Path, e.Message}) }

type ScanResult struct {
	Recognized        []ScanEntry `json:"recognized"`
	NeedsConfirmation []ScanEntry `json:"needs_confirmation"`
	Unknown           []ScanEntry `json:"unknown"`
	// Errors lista as pastas que não puderam ser examinadas ou reconhecidas.
	Errors []ScanError `json:"errors"`
}

func hasExe(dir string, depth int, errs *[]ScanError) bool {
	entries, err := os.ReadDir(dir)
	if err != nil {
		*errs = append(*errs, ScanError{dir, err.Error()})
		return false
	}
	found := false
	for _, e := range entries {
		p := filepath.Join(dir, e.Name())
		info, err := os.Stat(p)
		if err != nil {
			continue
		}
		if info.IsDir() {
			if depth < 2 && hasExe(p, depth+1, errs) {
				found = true
			}
		} else if isExe(p) && !isBadExe(e.Name()) {
			found = true
		}
	}
	return found
}

// hasExeAtGameRoot: pastas técnicas comuns podem conter o executável sem serem a pasta do jogo.
func hasExeAtGameRoot(dir string) bool {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return false
	}
	for _, e := range entries {
		p := filepath.Join(dir, e.Name())
		info, err := os.Stat(p)
		if err != nil {
			continue
		}
		if !info.IsDir() {
			if isExe(p) && !isBadExe(e.Name()) {
				return true
			}
			continue
		}
		switch strings.ToLower(e.Name()) {
		case "bin", "binaries", "binary", "x64", "x86", "win64", "win32":
			if hasExe(p, 0, &[]ScanError{}) {
				return true
			}
		}
	}
	return false
}

// ScanFolder varre as subpastas de root até depth níveis (1 = filhas diretas). Cada pasta com
// executável vira um jogo; não desce dentro de uma pasta já tratada como jogo.
func (c *Catalog) ScanFolder(root string, depth int, env core.Env, windows bool) (ScanResult, error) {
	out := ScanResult{Recognized: []ScanEntry{}, NeedsConfirmation: []ScanEntry{}, Unknown: []ScanEntry{}, Errors: []ScanError{}}
	var walk func(string, int) error
	walk = func(dir string, left int) error {
		entries, err := os.ReadDir(dir)
		if err != nil {
			out.Errors = append(out.Errors, ScanError{dir, err.Error()})
			return nil
		}
		var dirs []string
		for _, e := range entries {
			p := filepath.Join(dir, e.Name())
			if info, err := os.Stat(p); err == nil && info.IsDir() {
				dirs = append(dirs, p)
			}
		}
		sort.Strings(dirs)
		for _, d := range dirs {
			descer := func() error {
				if left > 1 {
					return walk(d, left-1)
				}
				return nil
			}
			if !hasExe(d, 0, &out.Errors) {
				if err := descer(); err != nil {
					return err
				}
				continue
			}
			r, err := c.Recognize(d, env, windows)
			if err != nil {
				out.Errors = append(out.Errors, ScanError{d, err.Error()})
				continue
			}
			if r.Confidence == ConfidenceNone && !hasExeAtGameRoot(d) {
				if err := descer(); err != nil {
					return err
				}
				continue
			}
			entry := ScanEntry{Path: d, Recognition: r}
			switch r.Confidence {
			case ConfidenceHigh:
				out.Recognized = append(out.Recognized, entry)
			case ConfidenceLow:
				out.NeedsConfirmation = append(out.NeedsConfirmation, entry)
			default:
				out.Unknown = append(out.Unknown, entry)
			}
		}
		return nil
	}
	if depth < 1 {
		depth = 1
	}
	return out, walk(root, depth)
}
