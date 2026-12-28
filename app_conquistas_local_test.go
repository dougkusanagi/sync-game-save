package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"sync-game-save/internal/achievements"
	"sync-game-save/internal/library"
)

// steamComConquistas cria a Steam de teste com o jogo 10: a conquista "a" desbloqueada e a "b" não.
func steamComConquistas(t *testing.T) (raiz, pasta string, id int64) {
	t.Helper()
	raiz, pasta = steamDeTeste(t)
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	conquista := func(bit, id string) string {
		return "\x00" + bit + "\x00\x01name\x00" + id + "\x00\x00display\x00\x00name\x00\x01english\x00Nome " + id + "\x00\x08\x08\x08"
	}
	lista, progresso := achievements.ArquivosLocais(raiz, "1", 10)
	escrever(t, lista, "\x0010\x00\x00stats\x00\x001\x00\x00bits\x00"+conquista("0", "a")+conquista("1", "b")+"\x08\x08\x08\x08")
	escrever(t, progresso, "\x00cache\x00\x001\x00\x02data\x00\x01\x00\x00\x00\x00AchievementTimes\x00\x020\x00"+string(binary.LittleEndian.AppendUint32(nil, 1700000000))+"\x08\x08\x08")
	id, err := (App{}).AdicionarJogo(library.NewGame{Name: "Jogo da Steam", Exe: "steam://rungameid/10", InstallDir: &pasta, Store: &library.Store{Name: "steam", ID: "10", Cloud: "loja"}})
	if err != nil {
		t.Fatal(err)
	}
	return raiz, pasta, id
}

// perfilFechado responde como a Steam responde para um perfil "Somente amigos".
type perfilFechado struct{ semRede bool }

func (p perfilFechado) Get(url string) (int, string, error) {
	if p.semRede {
		return 0, "", errors.New("sem internet")
	}
	if strings.Contains(url, "GlobalAchievementPercentages") {
		return 200, `{"achievementpercentages":{"achievements":[{"name":"a","percent":80},{"name":"b","percent":10}]}}`, nil
	}
	return 200, `<playerstats><privacyState>friendsonly</privacyState></playerstats>`, nil
}

func TestConquistasComPerfilFechadoVemDaSteamDestePC(t *testing.T) {
	_, _, id := steamComConquistas(t)
	v, err := conquistasDoJogo(id, false, perfilFechado{}, 1000)
	if err != nil || v.FromCache || v.Notice != nil || v.Summary.Unlocked != 1 || v.Summary.Total != 2 {
		t.Fatal(v, err)
	}
	if a := v.Set.Achievements[0]; !a.Unlocked || *a.UnlockTime != 1700000000 || a.Percent == nil || *a.Percent != 80 {
		t.Fatal(a)
	}
	// Sem internet, a raridade que já estava guardada continua.
	v, err = conquistasDoJogo(id, true, perfilFechado{semRede: true}, 5000)
	if err != nil || v.Summary.Unlocked != 1 || v.Set.Achievements[1].Percent == nil || *v.Set.Achievements[1].Percent != 10 {
		t.Fatal(v, err)
	}
}

func TestConquistasDestePCNaoValemParaOutraConta(t *testing.T) {
	_, _, id := steamComConquistas(t)
	lib, _ := abrirBiblioteca()
	lib.SetSetting("steam_id", "76561198000000001")
	lib.Close()
	if _, err := conquistasDoJogo(id, false, perfilFechado{semRede: true}, 1000); err == nil {
		t.Fatal("usou o progresso de outra conta")
	}
	if r, err := (App{}).ResumosConquistas(); err != nil || len(r) != 0 {
		t.Fatal(r, err)
	}
}

func TestResumosUsamASteamDestePCSemAbrirOJogo(t *testing.T) {
	raiz, _, id := steamComConquistas(t)
	r, err := (App{}).ResumosConquistas()
	if err != nil || len(r) != 1 || r[0].ID != id || r[0].Unlocked != 1 || r[0].Total != 2 || !r[0].ProgressKnown || len(r[0].Recentes) != 1 {
		t.Fatal(r, err)
	}
	if r[0].Proxima == nil || r[0].Proxima.ID != "b" {
		t.Fatal(r[0].Proxima)
	}
	// O jogo desbloqueou outra: o arquivo mudou e o resumo acompanha.
	_, progresso := achievements.ArquivosLocais(raiz, "1", 10)
	escrever(t, progresso, "\x00cache\x00\x001\x00\x02data\x00\x03\x00\x00\x00\x08\x08")
	if r, _ = (App{}).ResumosConquistas(); r[0].Unlocked != 2 || r[0].Proxima != nil {
		t.Fatal(r)
	}
	// O app guardou tudo: continua valendo sem os arquivos da Steam, e conta em Meu progresso.
	if err := os.Remove(progresso); err != nil {
		t.Fatal(err)
	}
	if r, err = (App{}).ResumosConquistas(); err != nil || len(r) != 1 || r[0].Unlocked != 2 {
		t.Fatal(r, err)
	}
	if h, err := (App{}).ConquistasHub(); err != nil || h.JogosCompletos != 1 {
		t.Fatal(h, err)
	}
}

func TestProximaConquistaEAMaisComumQueNaoEOculta(t *testing.T) {
	t.Setenv("SGS_DATA_DIR", t.TempDir())
	id, _ := (App{}).AdicionarJogo(library.NewGame{Name: "Jogo", Exe: "x.exe"})
	p := func(v float32) *float32 { return &v }
	bruto, _ := json.Marshal(achievements.Set{ProgressKnown: true, Achievements: []achievements.Achievement{
		{ID: "sem-dado"}, {ID: "feita", Unlocked: true, Percent: p(99)}, {ID: "oculta", Hidden: true, Percent: p(90)}, {ID: "rara", Percent: p(2)}, {ID: "comum", Percent: p(60)}}})
	lib, _ := abrirBiblioteca()
	lib.SaveAchievements(id, string(bruto), 1)
	lib.Close()
	if r, err := (App{}).ResumosConquistas(); err != nil || r[0].Proxima == nil || r[0].Proxima.ID != "comum" {
		t.Fatal(r, err)
	}
}
