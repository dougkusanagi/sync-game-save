package catalog

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"

	"sync-game-save/internal/core"
)

func gravar(t *testing.T, p string, b []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, b, 0644); err != nil {
		t.Fatal(err)
	}
}

// dataWin imita o começo de um data.win do GameMaker, com o nome do projeto no fim.
func dataWin(nome string) []byte {
	b := make([]byte, 80)
	copy(b, "FORM")
	copy(b[8:], "GEN8")
	binary.LittleEndian.PutUint32(b[16+40:], 84)
	b = binary.LittleEndian.AppendUint32(b, uint32(len(nome)))
	return append(b, nome...)
}

func TestSaveDeduzidoPeloMotorDoJogo(t *testing.T) {
	home := t.TempDir()
	env := core.Env{"home": home, "winLocalAppData": filepath.Join(home, "AppData", "Local")}
	um := func(arquivo string, conteudo []byte) SaveCandidate {
		t.Helper()
		dir := filepath.Join(t.TempDir(), "Jogo [demo]")
		gravar(t, filepath.Join(dir, filepath.FromSlash(arquivo)), conteudo)
		c := EngineSaves(dir, env)
		if len(c) != 1 {
			t.Fatalf("%s: %+v", arquivo, c)
		}
		return c[0]
	}
	// A pasta do GameMaker é certa mesmo antes da primeira partida.
	if c := um("data.win", dataWin("REDO!")); c.Logical != "<winLocalAppData>/REDO_" || !c.Selected || c.Exists {
		t.Fatalf("%+v", c)
	}
	unity := []byte("Estudio\nJogo: Dois\n")
	pasta := filepath.Join(home, "AppData", "LocalLow", "Estudio", "Jogo_ Dois")
	if c := um("Jogo_Data/app.info", unity); c.Logical != "<home>/AppData/LocalLow/Estudio/Jogo_ Dois" || c.Selected {
		t.Fatalf("%+v", c)
	}
	// Registro do motor não é save.
	gravar(t, filepath.Join(pasta, "Player.log"), []byte("x"))
	gravar(t, filepath.Join(pasta, "Unity", "a", "b.json"), []byte("x"))
	if c := um("Jogo_Data/app.info", unity); c.Selected {
		t.Fatalf("%+v", c)
	}
	gravar(t, filepath.Join(pasta, "save.dat"), []byte("x"))
	if c := um("Jogo_Data/app.info", unity); !c.Selected {
		t.Fatalf("%+v", c)
	}
	gravar(t, filepath.Join(home, "AppData", "Local", "Proj", "Saved", "SaveGames", "a.sav"), []byte("x"))
	if c := um("Proj/Content/Paks/a.pak", nil); c.Logical != "<winLocalAppData>/Proj/Saved/SaveGames" || !c.Selected {
		t.Fatalf("%+v", c)
	}
}

func TestDataWinEstragadoNaoDaPasta(t *testing.T) {
	ruim := dataWin("X")
	binary.LittleEndian.PutUint32(ruim[80:], 1<<30)
	for _, b := range [][]byte{nil, []byte("FORM"), dataWin(""), dataWin(".."), ruim} {
		dir := t.TempDir()
		gravar(t, filepath.Join(dir, "data.win"), b)
		if c := EngineSaves(dir, core.Env{"winLocalAppData": t.TempDir()}); len(c) != 0 {
			t.Fatalf("%q: %+v", b, c)
		}
	}
}
