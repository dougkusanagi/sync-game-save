package achievements

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

// A Steam guarda neste PC a lista de conquistas de cada jogo e o que a conta desbloqueou. Estes
// arquivos não dependem da internet nem da privacidade do perfil.

var errKV = errors.New("arquivo da Steam num formato que não reconheço")

type campoKV struct {
	chave string
	// valor é um bloco (kv), um texto ou um uint64.
	valor any
}
type kv []campoKV

func (b kv) bloco(chave string) kv {
	for _, c := range b {
		if v, ok := c.valor.(kv); ok && strings.EqualFold(c.chave, chave) {
			return v
		}
	}
	return nil
}

func (b kv) texto(chave string) string {
	for _, c := range b {
		if strings.EqualFold(c.chave, chave) {
			switch v := c.valor.(type) {
			case string:
				return v
			case uint64:
				return strconv.FormatUint(v, 10)
			}
		}
	}
	return ""
}

func (b kv) numero(chave string) uint64 {
	n, _ := strconv.ParseUint(b.texto(chave), 10, 64)
	return n
}

// lerKV lê o formato binário de chaves e valores da Valve.
func lerKV(dados []byte) (kv, error) {
	bloco, _, err := lerBlocoKV(dados, 0)
	return bloco, err
}

func lerBlocoKV(d []byte, nivel int) (kv, []byte, error) {
	texto := func() (string, bool) {
		i := bytes.IndexByte(d, 0)
		if i < 0 {
			return "", false
		}
		s := string(d[:i])
		d = d[i+1:]
		return s, true
	}
	if nivel > 32 {
		return nil, nil, errKV
	}
	var out kv
	for len(d) > 0 {
		tipo := d[0]
		d = d[1:]
		if tipo == 8 {
			return out, d, nil
		}
		chave, ok := texto()
		if !ok {
			return nil, nil, errKV
		}
		var valor any
		switch tipo {
		case 0:
			filho, resto, err := lerBlocoKV(d, nivel+1)
			if err != nil {
				return nil, nil, err
			}
			valor, d = filho, resto
		case 1:
			if valor, ok = texto(); !ok {
				return nil, nil, errKV
			}
		case 2, 3, 4, 6:
			if len(d) < 4 {
				return nil, nil, errKV
			}
			valor, d = uint64(binary.LittleEndian.Uint32(d)), d[4:]
		case 7, 10:
			if len(d) < 8 {
				return nil, nil, errKV
			}
			valor, d = binary.LittleEndian.Uint64(d), d[8:]
		default:
			return nil, nil, errKV
		}
		out = append(out, campoKV{chave, valor})
	}
	if nivel > 0 {
		return nil, nil, errKV
	}
	return out, nil, nil
}

// ArquivosLocais são os dois arquivos da Steam com a lista e o progresso de um jogo.
func ArquivosLocais(raiz, conta string, app uint64) (lista, progresso string) {
	dir := filepath.Join(raiz, "appcache", "stats")
	return filepath.Join(dir, fmt.Sprintf("UserGameStatsSchema_%d.bin", app)), filepath.Join(dir, fmt.Sprintf("UserGameStats_%s_%d.bin", conta, app))
}

// Local lê as conquistas que a Steam guardou neste PC para esta conta. Devolve false quando falta um
// dos arquivos ou quando o jogo não tem conquistas.
func Local(raiz, conta string, app uint64) (Set, bool) {
	arqLista, arqProgresso := ArquivosLocais(raiz, conta, app)
	esquema, err1 := os.ReadFile(arqLista)
	usuario, err2 := os.ReadFile(arqProgresso)
	if raiz == "" || conta == "" || err1 != nil || err2 != nil {
		return Set{}, false
	}
	return ParseLocal(esquema, usuario, app)
}

// ParseLocal junta a lista de conquistas com o progresso. Cada grupo guarda até 32 conquistas, uma por bit.
func ParseLocal(esquema, usuario []byte, app uint64) (Set, bool) {
	raiz, err1 := lerKV(esquema)
	progresso, err2 := lerKV(usuario)
	if err1 != nil || err2 != nil || len(raiz) == 0 {
		return Set{}, false
	}
	feito := progresso.bloco("cache")
	icone := func(nome string) string {
		if nome == "" {
			return ""
		}
		return fmt.Sprintf("https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/%d/%s", app, nome)
	}
	set := Set{ProgressKnown: true}
	for _, grupo := range raiz.bloco(strconv.FormatUint(app, 10)).bloco("stats") {
		g, _ := grupo.valor.(kv)
		bits := g.bloco("bits")
		if bits == nil {
			continue
		}
		sort.SliceStable(bits, func(i, j int) bool {
			a, _ := strconv.Atoi(bits[i].chave)
			b, _ := strconv.Atoi(bits[j].chave)
			return a < b
		})
		meu := feito.bloco(grupo.chave)
		marcados, datas := meu.numero("data"), meu.bloco("AchievementTimes")
		for _, bit := range bits {
			n, err := strconv.Atoi(bit.chave)
			c, ok := bit.valor.(kv)
			if err != nil || n < 0 || n > 31 || !ok || c.texto("name") == "" {
				continue
			}
			v := c.bloco("display")
			a := Achievement{
				ID: c.texto("name"), Name: traduzido(v, "name"), Description: traduzido(v, "desc"),
				Icon: icone(v.texto("icon")), IconGray: icone(v.texto("icon_gray")),
				Hidden: v.texto("hidden") == "1", Unlocked: marcados&(1<<n) != 0,
			}
			if a.Name == "" {
				a.Name = a.ID
			}
			if t := datas.numero(bit.chave); a.Unlocked && t > 0 {
				a.UnlockTime = &t
			}
			set.Achievements = append(set.Achievements, a)
		}
	}
	return set, len(set.Achievements) > 0
}

// traduzido prefere o português do Brasil, depois o de Portugal e o inglês.
func traduzido(v kv, campo string) string {
	idiomas := v.bloco(campo)
	for _, i := range []string{"brazilian", "portuguese", "english"} {
		if s := idiomas.texto(i); s != "" {
			return s
		}
	}
	return v.texto(campo)
}

// Juntar soma ao conjunto o que a outra fonte sabe da mesma conta: o que foi desbloqueado, quando e a
// raridade. Uma conquista desbloqueada em qualquer uma das fontes está desbloqueada. As que só a outra
// fonte conhece, como as de uma atualização do jogo, entram no fim.
func (s *Set) Juntar(outra Set) (mudou bool) {
	porID := make(map[string]Achievement, len(outra.Achievements))
	for _, a := range outra.Achievements {
		porID[strings.ToLower(a.ID)] = a
	}
	iguais := map[string]bool{}
	for i := range s.Achievements {
		a := &s.Achievements[i]
		id := strings.ToLower(a.ID)
		o, ok := porID[id]
		if !ok {
			continue
		}
		iguais[id] = true
		if o.Unlocked && !a.Unlocked {
			a.Unlocked, mudou = true, true
		}
		if o.Unlocked && a.UnlockTime == nil && o.UnlockTime != nil {
			a.UnlockTime, mudou = o.UnlockTime, true
		}
		if a.Percent == nil && o.Percent != nil {
			a.Percent, a.Tier, mudou = o.Percent, o.Tier, true
		}
	}
	// Sem nenhuma em comum, as listas não são do mesmo jogo ou não usam os mesmos IDs.
	if len(iguais) > 0 {
		for _, a := range outra.Achievements {
			if !iguais[strings.ToLower(a.ID)] {
				s.Achievements, mudou = append(s.Achievements, a), true
			}
		}
	}
	if outra.ProgressKnown && !s.ProgressKnown {
		s.ProgressKnown, mudou = true, true
	}
	return mudou
}

// ComRaridade completa a porcentagem global, que é pública e não depende do perfil.
func (s *Set) ComRaridade(http HTTP, app uint64) {
	status, body, err := http.Get(fmt.Sprintf("%s/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=%d", base, app))
	if err != nil || status != 200 {
		return
	}
	pct, err := ParsePercentages(body)
	if err != nil {
		return
	}
	// O XML do perfil traz o id em minúsculas; a raridade global usa o id original.
	lower := make(map[string]float32, len(pct))
	for k, v := range pct {
		lower[strings.ToLower(k)] = v
	}
	applyPercentages(s.Achievements, lower, true)
}
