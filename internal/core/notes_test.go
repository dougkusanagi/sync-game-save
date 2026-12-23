package core

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func versoesDeTeste(t *testing.T, n int) string {
	t.Helper()
	dir := t.TempDir()
	save := filepath.Join(dir, "save")
	cloud := filepath.Join(dir, "cloud")
	if err := os.Mkdir(save, 0755); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= n; i++ {
		if err := os.WriteFile(filepath.Join(save, "slot"), []byte(fmt.Sprintf("save %d", i)), 0644); err != nil {
			t.Fatal(err)
		}
		if _, err := CreateSnapshot(cloud, []Root{{Path: save}}, fmt.Sprintf("%d_PC", i*100), "PC", nil); err != nil {
			t.Fatal(err)
		}
	}
	return cloud
}

func TestLimpezaPreservaVersoesGuardadas(t *testing.T) {
	cloud := versoesDeTeste(t, 5)
	if err := WriteNote(cloud, "100_PC", VersionNote{Name: "Antes do chefe", Kept: true}); err != nil {
		t.Fatal(err)
	}
	secs := int64(90)
	if err := WriteNote(cloud, "200_PC", VersionNote{PlaytimeSecs: &secs}); err != nil {
		t.Fatal(err)
	}
	removed, err := PruneSnapshots(cloud, 2)
	if err != nil || !slices.Equal(removed, []string{"300_PC", "200_PC"}) {
		t.Fatal(removed, err)
	}
	if ids, err := ListSnapshots(cloud); err != nil || !slices.Equal(ids, []string{"500_PC", "400_PC", "100_PC"}) {
		t.Fatal(ids, err)
	}
	if _, err := os.Stat(filepath.Join(cloud, "notas", "200_PC.json")); !os.IsNotExist(err) {
		t.Fatal("a nota da versão apagada ficou", err)
	}
	if n, err := ReadNote(cloud, "100_PC"); err != nil || !n.Kept || n.Name != "Antes do chefe" {
		t.Fatal(n, err)
	}
}

func TestLimpezaParaSeNaoConsegueLerUmaNota(t *testing.T) {
	cloud := versoesDeTeste(t, 4)
	if err := WriteNote(cloud, "100_PC", VersionNote{Kept: true}); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cloud, "notas", "100_PC.json"), []byte(`{"kept":`), 0644); err != nil {
		t.Fatal(err)
	}
	if removed, err := PruneSnapshots(cloud, 1); err == nil || len(removed) != 0 {
		t.Fatal(removed, err)
	}
}

func TestNotaRecusaCaminhoForaDaPasta(t *testing.T) {
	for _, id := range []string{"", "..", "../x", "a/b"} {
		if err := WriteNote(t.TempDir(), id, VersionNote{}); err == nil {
			t.Fatal(id)
		}
	}
}

func TestTamanhoDaVersao(t *testing.T) {
	cloud := versoesDeTeste(t, 1)
	if n, b, err := SnapshotSize(cloud, "100_PC"); err != nil || n != 1 || b != 6 {
		t.Fatal(n, b, err)
	}
}
