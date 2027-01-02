package core

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPastaAmplaNaoViraJogo(t *testing.T) {
	if newDirTracker(filepath.VolumeName(os.TempDir())+string(filepath.Separator)) != nil {
		t.Fatal("a raiz do disco foi aceita como pasta de jogo")
	}
	tr := newDirTracker(filepath.Join(t.TempDir(), "jogo"))
	// Nenhum processo da pasta: nem o processo 0 nem os filhos dele podem contar como jogo.
	if tr == nil || tr.Refresh([]ProcessInfo{{PID: 0}, {PID: 4, Parent: 0}, {PID: 9, Parent: 4, Executable: "C:/Windows/x.exe"}}) {
		t.Fatal("o sistema foi confundido com o jogo")
	}
}

func TestLojaQueNaoAbreOJogoRespeitaOPrazo(t *testing.T) {
	batidas := 0
	_, err := RunStoreGame(StoreGame{Key: "chave", Dir: filepath.Join(t.TempDir(), "jogo"), Launch: func() error { return nil }, StartTimeout: 500 * time.Millisecond, Every: time.Millisecond, Tick: func() { batidas++ }, Started: func() { t.Fatal("avisou que o jogo começou") }})
	var naoAbriu *StartError
	if !errors.Is(err, ErrStoreTimeout) || !errors.As(err, &naoAbriu) || batidas == 0 || ProcessRunning("chave") {
		t.Fatal(err, batidas)
	}
	falha := errors.New("sem launcher")
	if _, err := RunStoreGame(StoreGame{Key: "chave", Dir: filepath.Join(t.TempDir(), "jogo"), Launch: func() error { return falha }, StartTimeout: time.Minute, Every: time.Hour}); !errors.Is(err, falha) || !errors.As(err, &naoAbriu) {
		t.Fatal(err)
	}
}
