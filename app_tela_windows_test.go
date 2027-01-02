//go:build windows

package main

import (
	"os"
	"path/filepath"
	"testing"
	"unsafe"
)

func TestProgramaDaSteam(t *testing.T) {
	raiz := t.TempDir()
	t.Setenv("SGS_STEAM_DIR", raiz)
	if err := os.Mkdir(filepath.Join(raiz, "steamapps"), 0755); err != nil {
		t.Fatal(err)
	}
	if exe := programaDaSteam(); exe != "" {
		t.Fatal("sem steam.exe, o endereço deve ir pelo sistema:", exe)
	}
	quer := filepath.Join(raiz, "steam.exe")
	if err := os.WriteFile(quer, nil, 0755); err != nil {
		t.Fatal(err)
	}
	if exe := programaDaSteam(); exe != quer {
		t.Fatal(exe)
	}
}

// O Windows ignora, sem avisar, uma entrada com o tamanho errado.
func TestTamanhoDaEntradaDeMouse(t *testing.T) {
	quer := uintptr(40)
	if unsafe.Sizeof(uintptr(0)) == 4 {
		quer = 28
	}
	if n := unsafe.Sizeof(entradaDeMouse{}); n != quer {
		t.Fatal(n)
	}
}
