package core

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type Engine struct {
	GameDir          string
	Roots            []Root
	StateDir, Device string
	Now              uint64
}
type BeforeStatus int

const (
	Ready BeforeStatus = iota
	RestoredFromCloud
	UploadedLocal
	SyncConflict
	LockedByOther
)

type SideSummary struct {
	UpdatedAt *uint64 `json:"updated_at"`
	Files     int     `json:"files"`
	Bytes     uint64  `json:"bytes"`
	Device    string  `json:"device,omitempty"`
}

type BeforeResult struct {
	Status BeforeStatus
	Device string
	Local  *SideSummary
	Cloud  *SideSummary
}
type Choice int

const (
	UseLocal Choice = iota
	UseCloud
)

func (e Engine) base() (*string, error) {
	b, err := os.ReadFile(filepath.Join(e.StateDir, "base.json"))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var v baseState
	if err := json.Unmarshal(b, &v); err != nil {
		// Base ilegível (ex.: queda de energia): sem base, a dúvida vira conflito e o usuário escolhe.
		return nil, nil
	}
	// A base só vale para a pasta da nuvem em que foi gravada. Em outra pasta, o histórico é outro.
	if v.GameDir != "" && v.GameDir != normalDir(e.GameDir) {
		return nil, nil
	}
	return v.Digest, nil
}

// baseState é o conteúdo de base.json. Arquivos antigos não têm game_dir e continuam valendo.
type baseState struct {
	Digest  *string `json:"digest"`
	GameDir string  `json:"game_dir,omitempty"`
}

func normalDir(dir string) string {
	if abs, err := filepath.Abs(dir); err == nil {
		dir = abs
	}
	return processPath(dir)
}

func (e Engine) setBase(digest string) error {
	if err := os.MkdirAll(e.StateDir, 0755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(baseState{&digest, normalDir(e.GameDir)}, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(filepath.Join(e.StateDir, "base.json"), b)
}
func (e Engine) snapshotID() (string, error) {
	base := fmt.Sprintf("%d_%s", e.Now, e.Device)
	for n := 0; ; n++ {
		id := base
		if n > 0 {
			id = fmt.Sprintf("%s~sgs-%d", base, n)
		}
		_, err := os.Stat(filepath.Join(e.GameDir, "snapshots", id))
		if errors.Is(err, os.ErrNotExist) {
			return id, nil
		}
		if err != nil {
			return "", err
		}
	}
}
func (e Engine) upload(expected *Index) error {
	id, err := e.snapshotID()
	if err != nil {
		return err
	}
	head, err := CreateSnapshot(e.GameDir, e.Roots, id, e.Device, expected)
	if err != nil {
		return err
	}
	return e.setBase(head.IndexDigest)
}
func (e Engine) restore(head *Head, reason string) error {
	if head == nil || !safeKey(head.Snapshot) {
		return errors.New("versão da nuvem inválida")
	}
	if err := RestoreSnapshot(filepath.Join(e.GameDir, "snapshots", head.Snapshot), e.Roots, filepath.Join(e.StateDir, "backups", fmt.Sprintf("%d_%s", e.Now, reason))); err != nil {
		return err
	}
	return e.setBase(head.IndexDigest)
}
func (e Engine) BeforeLaunch(force bool) (BeforeResult, error) {
	status, lock, err := LockState(e.GameDir, e.Device, e.Now)
	if err != nil {
		return BeforeResult{}, err
	}
	if status == LockHeldByOther && !force {
		return BeforeResult{Status: LockedByOther, Device: lock.Device}, nil
	}
	head, err := ReadHead(e.GameDir)
	if err != nil {
		return BeforeResult{}, err
	}
	local, err := ScanRoots(e.Roots)
	if err != nil {
		return BeforeResult{}, err
	}
	base, err := e.base()
	if err != nil {
		return BeforeResult{}, err
	}
	var cloud *string
	if head != nil {
		cloud = &head.IndexDigest
	}
	result := BeforeResult{Status: Ready}
	action := Decide(base, local, cloud)
	switch {
	case action == UploadLocal && len(local.Files) == 0:
		// O save sumiu deste PC, mas há uma versão guardada: abrir em silêncio esconderia o progresso.
		action = Conflict
	case action == RestoreFromCloud && base != nil && len(headCopies(e.GameDir, *base)) > 0:
		// O serviço de nuvem trocou o head.json por outro e guardou o deste PC como cópia de conflito.
		action = Conflict
	}
	switch action {
	case Nothing:
		if cloud != nil {
			if err := e.setBase(*cloud); err != nil {
				return BeforeResult{}, err
			}
		}
	case RestoreFromCloud:
		if err := e.restore(head, "antes-de-restaurar"); err != nil {
			return BeforeResult{}, err
		}
		result.Status = RestoredFromCloud
	case UploadLocal:
		if err := e.upload(nil); err != nil {
			return BeforeResult{}, err
		}
		result.Status = UploadedLocal
	case Conflict:
		localSummary := summarizeLocal(e.Roots, local)
		cloudSummary := summarizeCloud(e.GameDir, head)
		return BeforeResult{Status: SyncConflict, Local: &localSummary, Cloud: &cloudSummary}, nil
	}
	if err := AcquireLock(e.GameDir, e.Device, e.Now); err != nil {
		return BeforeResult{}, err
	}
	return result, nil
}
// BeforeStoreLaunch prepara a abertura de um jogo cujo save já é sincronizado pela loja. Nunca grava
// no save deste PC: só guarda, antes, o progresso que ainda não tem cópia. A loja pode trocá-lo ao abrir.
func (e Engine) BeforeStoreLaunch(force bool) (BeforeResult, error) {
	status, lock, err := LockState(e.GameDir, e.Device, e.Now)
	if err != nil {
		return BeforeResult{}, err
	}
	if status == LockHeldByOther && !force {
		return BeforeResult{Status: LockedByOther, Device: lock.Device}, nil
	}
	head, err := ReadHead(e.GameDir)
	if err != nil {
		return BeforeResult{}, err
	}
	local, err := ScanRoots(e.Roots)
	if err != nil {
		return BeforeResult{}, err
	}
	base, err := e.base()
	if err != nil {
		return BeforeResult{}, err
	}
	var cloud *string
	if head != nil {
		cloud = &head.IndexDigest
	}
	result := BeforeResult{Status: Ready}
	// Com outra versão na pasta, este save pode ser o mais antigo: não toma o lugar dela.
	if Decide(base, local, cloud) == UploadLocal && len(local.Files) > 0 {
		if err := e.upload(nil); err != nil {
			return BeforeResult{}, err
		}
		result.Status = UploadedLocal
	}
	return result, AcquireLock(e.GameDir, e.Device, e.Now)
}
func (e Engine) Resolve(choice Choice) error {
	base, err := e.base()
	if err != nil {
		return err
	}
	switch choice {
	case UseLocal:
		local, err := ScanRoots(e.Roots)
		if err != nil {
			return err
		}
		// Sem save neste PC, nada é enviado: um snapshot vazio apagaria o save dos outros PCs.
		if len(local.Files) > 0 {
			if err := e.upload(&local); err != nil {
				return err
			}
		}
	case UseCloud:
		head, err := ReadHead(e.GameDir)
		if err != nil {
			return err
		}
		if err := e.restore(head, "conflito"); err != nil {
			return err
		}
	default:
		return errors.New("escolha de conflito inválida")
	}
	if base != nil {
		// As cópias são só ponteiros; as versões continuam em snapshots/.
		for _, copia := range headCopies(e.GameDir, *base) {
			_ = os.Remove(copia)
		}
	}
	return AcquireLock(e.GameDir, e.Device, e.Now)
}

func summarizeLocal(roots []Root, idx Index) SideSummary {
	var total uint64
	var latest uint64
	for key, entry := range idx.Files {
		total += entry.Size
		if p, ok := Locate(roots, key); ok {
			if info, err := os.Stat(p); err == nil && info.ModTime().Unix() > 0 {
				if ts := uint64(info.ModTime().Unix()); ts > latest {
					latest = ts
				}
			}
		}
	}
	var updated *uint64
	if latest > 0 {
		updated = &latest
	}
	return SideSummary{UpdatedAt: updated, Files: len(idx.Files), Bytes: total}
}

func summarizeCloud(gameDir string, head *Head) SideSummary {
	if head == nil {
		return SideSummary{}
	}
	out := SideSummary{Device: head.Device}
	if ts, err := strconv.ParseUint(strings.SplitN(head.Snapshot, "_", 2)[0], 10, 64); err == nil && ts > 0 {
		out.UpdatedAt = &ts
	}
	if idx, err := VerifySnapshot(filepath.Join(gameDir, "snapshots", head.Snapshot)); err == nil {
		out.Files = len(idx.Files)
		for _, entry := range idx.Files {
			out.Bytes += entry.Size
		}
	}
	return out
}
func (e Engine) AfterExit(beat func()) (bool, error) { return e.afterExit(beat, time.Sleep) }
func (e Engine) afterExit(beat func(), sleep func(time.Duration)) (bool, error) {
	wait := func() {
		sleep(time.Second)
		if beat != nil {
			beat()
		}
	}
	for n := 0; n < 3; n++ {
		wait()
	}
	local, err := ScanRoots(e.Roots)
	if err != nil {
		return false, err
	}
	stable := false
	for n := 0; n < 60; n++ {
		wait()
		next, err := ScanRoots(e.Roots)
		if err != nil {
			return false, err
		}
		if local.Digest() == next.Digest() {
			local = next
			stable = true
			break
		}
		local = next
	}
	if !stable {
		return false, errors.New("os arquivos de save continuam mudando; feche o jogo e tente sincronizar novamente")
	}
	base, err := e.base()
	if err != nil {
		return false, err
	}
	digest := local.Digest()
	created := false
	if (base == nil || *base != digest) && len(local.Files) > 0 {
		head, err := ReadHead(e.GameDir)
		if err != nil {
			return false, err
		}
		// A nuvem da loja pode ter trazido o save que outro PC já guardou: não duplica a versão.
		if head != nil && head.IndexDigest == digest {
			if err := e.setBase(digest); err != nil {
				return false, err
			}
		} else {
			if err := e.upload(&local); err != nil {
				return false, err
			}
			created = true
		}
	}
	if err := ReleaseLock(e.GameDir, e.Device); err != nil {
		return false, err
	}
	return created, nil
}
