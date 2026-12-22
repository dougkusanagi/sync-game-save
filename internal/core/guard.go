package core

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
)

// ErrGameBusy diz que outra janela do app ou o comando sgs está usando o jogo neste PC.
var ErrGameBusy = errors.New("Este jogo está aberto ou sendo sincronizado por outro programa neste PC (outra janela do app ou o comando sgs). Aguarde terminar e tente de novo.")

// GuardGame reserva o jogo entre os processos deste PC. O lock.json não serve para isso: ele é da
// nuvem e só separa PCs. O sistema solta a reserva sozinho se o processo cair.
func GuardGame(gameDir string) (release func(), err error) {
	base, err := os.UserCacheDir()
	if err != nil {
		base = os.TempDir()
	}
	dir := filepath.Join(base, "SyncGameSave", "guard")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}
	sum := sha256.Sum256([]byte(normalDir(gameDir)))
	f, err := os.OpenFile(filepath.Join(dir, hex.EncodeToString(sum[:8])+".lock"), os.O_CREATE|os.O_RDWR, 0644)
	if err != nil {
		return nil, err
	}
	if err := lockFile(f); err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil
}
