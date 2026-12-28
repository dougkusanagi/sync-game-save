package achievements

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
)

// Montadores do formato binário da Steam, para os testes não dependerem de arquivos reais.
func bloco(chave string, filhos ...string) string {
	s := "\x00" + chave + "\x00"
	for _, f := range filhos {
		s += f
	}
	return s + "\x08"
}
func texto(chave, v string) string { return "\x01" + chave + "\x00" + v + "\x00" }
func numero(chave string, v uint32) string {
	return "\x02" + chave + "\x00" + string(binary.LittleEndian.AppendUint32(nil, v))
}
func conquista(bit, id string, oculta string, nomes ...string) string {
	return bloco(bit, texto("name", id), bloco("display", bloco("name", nomes...), bloco("desc", texto("english", "Do it")), texto("hidden", oculta), texto("icon", "a.jpg"), texto("icon_gray", "b.jpg")))
}

var esquemaLocal = bloco("10", bloco("stats",
	bloco("1", texto("type", "1"), texto("name", "mortes")),
	bloco("2", texto("type", "4"), bloco("bits",
		conquista("31", "ULTIMA", "1", texto("english", "Last")),
		conquista("0", "PRIMEIRA", "0", texto("english", "First"), texto("brazilian", "Primeira"))))))

// O bit 31 confere que o número é lido sem sinal.
var progressoLocal = bloco("cache", bloco("2", numero("data", 1<<31), bloco("AchievementTimes", numero("31", 1700000000))))

func TestParseLocalJuntaListaEProgresso(t *testing.T) {
	set, ok := ParseLocal([]byte(esquemaLocal), []byte(progressoLocal), 10)
	if !ok || !set.ProgressKnown || len(set.Achievements) != 2 {
		t.Fatal(set, ok)
	}
	a, b := set.Achievements[0], set.Achievements[1]
	if a.ID != "PRIMEIRA" || a.Name != "Primeira" || a.Description != "Do it" || a.Unlocked || a.Hidden || a.UnlockTime != nil {
		t.Fatal(a)
	}
	if b.ID != "ULTIMA" || b.Name != "Last" || !b.Unlocked || !b.Hidden || b.UnlockTime == nil || *b.UnlockTime != 1700000000 {
		t.Fatal(b)
	}
	if a.Icon != "https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/10/a.jpg" {
		t.Fatal(a.Icon)
	}
}

func TestParseLocalRecusaArquivoCortadoSemQuebrar(t *testing.T) {
	for i := range len(esquemaLocal) {
		if set, ok := ParseLocal([]byte(esquemaLocal[:i]), []byte(progressoLocal), 10); ok {
			t.Fatal(i, set)
		}
	}
	for i := 1; i < len(progressoLocal); i++ {
		if set, ok := ParseLocal([]byte(esquemaLocal), []byte(progressoLocal[:i]), 10); ok {
			t.Fatal(i, set)
		}
	}
	if _, ok := ParseLocal([]byte(bloco("10", bloco("stats"))), []byte(progressoLocal), 10); ok {
		t.Fatal("jogo sem conquistas aceito")
	}
	fundo := ""
	for range 100 {
		fundo += "\x00a\x00"
	}
	if _, err := lerKV([]byte(fundo)); err == nil {
		t.Fatal("blocos sem fim aceitos")
	}
}

func TestLocalPrecisaDosDoisArquivos(t *testing.T) {
	raiz := t.TempDir()
	lista, progresso := ArquivosLocais(raiz, "1", 10)
	os.MkdirAll(filepath.Dir(lista), 0755)
	os.WriteFile(lista, []byte(esquemaLocal), 0644)
	if _, ok := Local(raiz, "1", 10); ok {
		t.Fatal("sem o progresso não dá para saber o que foi desbloqueado")
	}
	os.WriteFile(progresso, []byte(progressoLocal), 0644)
	if set, ok := Local(raiz, "1", 10); !ok || set.Summary().Unlocked != 1 {
		t.Fatal(set, ok)
	}
	if _, ok := Local(raiz, "2", 10); ok {
		t.Fatal("progresso de outra conta")
	}
}

func TestJuntarNuncaPerdeDesbloqueio(t *testing.T) {
	quando, pct := uint64(5), float32(3)
	raro := TierFromPercent(pct)
	a := Set{Achievements: []Achievement{{ID: "a", Unlocked: true}, {ID: "b"}, {ID: "c"}}}
	b := Set{ProgressKnown: true, Achievements: []Achievement{{ID: "A"}, {ID: "B", Unlocked: true, UnlockTime: &quando, Percent: &pct, Tier: &raro}}}
	if !a.Juntar(b) || !a.ProgressKnown || !a.Achievements[0].Unlocked || a.Achievements[2].Unlocked {
		t.Fatal(a)
	}
	if x := a.Achievements[1]; !x.Unlocked || *x.UnlockTime != 5 || *x.Percent != 3 || *x.Tier != raro {
		t.Fatal(x)
	}
	if a.Juntar(b) {
		t.Fatal("a segunda vez não muda nada")
	}
	// Uma atualização do jogo trouxe a "d"; a lista de outro jogo não entra.
	if !a.Juntar(Set{Achievements: []Achievement{{ID: "a"}, {ID: "d", Unlocked: true}}}) || len(a.Achievements) != 4 || !a.Achievements[3].Unlocked {
		t.Fatal(a)
	}
	if a.Juntar(Set{Achievements: []Achievement{{ID: "x"}}}) || len(a.Achievements) != 4 {
		t.Fatal(a)
	}
}
