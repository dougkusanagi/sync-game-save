package core

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// SaveStatus compara o save deste PC com a pasta de sincronização, sem mudar nada.
type SaveStatus string

const (
	// SaveNone: não há save neste PC nem versão guardada.
	SaveNone     SaveStatus = "vazio"
	SaveSynced   SaveStatus = "em_dia"
	SaveToSend   SaveStatus = "enviar"
	SaveToGet    SaveStatus = "receber"
	SaveConflict SaveStatus = "conflito"
	// SaveMissing: há uma versão guardada, mas o save que estava neste PC sumiu.
	SaveMissing SaveStatus = "sem_save"
)

// SaveState diz o que falta para o save local ficar em dia. device é o PC da versão guardada.
func (e Engine) SaveState(local Index) (status SaveStatus, device string, err error) {
	head, err := ReadHead(e.GameDir)
	if err != nil {
		return "", "", err
	}
	base, err := e.base()
	if err != nil {
		return "", "", err
	}
	var cloud *string
	if head != nil {
		cloud, device = &head.IndexDigest, head.Device
	}
	switch e.decide(base, local, cloud) {
	case UploadLocal:
		return SaveToSend, device, nil
	case RestoreFromCloud:
		return SaveToGet, device, nil
	case Conflict:
		if len(local.Files) == 0 {
			return SaveMissing, device, nil
		}
		return SaveConflict, device, nil
	}
	if head == nil {
		return SaveNone, "", nil
	}
	return SaveSynced, device, nil
}

// CanSendUnattended diz se o save pode ser enviado sem o usuário pedir. Exige que este PC já tenha
// sincronizado o jogo nesta pasta e que nenhum arquivo da versão atual tenha sumido: uma desinstalação
// pode apagar só parte do save, e enviar o resto o levaria aos outros PCs.
func (e Engine) CanSendUnattended(local Index) (bool, error) {
	head, err := ReadHead(e.GameDir)
	if err != nil || head == nil || !safeKey(head.Snapshot) {
		return false, err
	}
	base, err := e.base()
	if err != nil || base == nil {
		return false, err
	}
	b, err := os.ReadFile(filepath.Join(e.GameDir, "snapshots", head.Snapshot, "index.json"))
	if err != nil {
		return false, err
	}
	var saved Index
	if err := json.Unmarshal(b, &saved); err != nil {
		return false, err
	}
	for key := range saved.Files {
		if _, ok := local.Files[key]; !ok {
			return false, nil
		}
	}
	return len(local.Files) > 0, nil
}
