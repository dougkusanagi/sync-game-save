package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"

	"sync-game-save/internal/achievements"
	"sync-game-save/internal/library"
	"sync-game-save/internal/lojas"
)

// VistaConquistas tem o mesmo formato JSON da versão Rust.
type VistaConquistas struct {
	Set       achievements.Set     `json:"set"`
	Summary   achievements.Summary `json:"summary"`
	FromCache bool                 `json:"from_cache"`
	FetchedAt int64                `json:"fetched_at"`
	// Notice é o motivo para mostrar dados incompletos ou antigos, em linguagem simples.
	Notice *string `json:"notice"`
}

func novaVista(set achievements.Set, em int64, cache bool, aviso *string) VistaConquistas {
	return VistaConquistas{Set: set, Summary: set.Summary(), FromCache: cache, FetchedAt: em, Notice: aviso}
}

// DefinirCredenciaisSteam guarda a chave de API e o SteamID do usuário. A chave nunca volta
// para a interface.
func (App) DefinirCredenciaisSteam(chave, steamID string) error {
	chave, steamID = strings.TrimSpace(chave), strings.TrimSpace(steamID)
	if steamID != "" && strings.Trim(steamID, "0123456789") != "" {
		return errors.New("O SteamID deve ter só números (o \"SteamID64\", com 17 dígitos).")
	}
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	if err := lib.SetSetting("steam_api_key", chave); err != nil {
		return err
	}
	return lib.SetSetting("steam_id", steamID)
}

// DefinirChaveSteamGridDB guarda a chave do SteamGridDB, usada só para buscar capas.
// Vazia remove a chave.
func (App) DefinirChaveSteamGridDB(chave string) error {
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	return lib.SetSetting("steamgriddb_api_key", strings.TrimSpace(chave))
}

// Conquistas devolve as conquistas do jogo. Usa o cache se foi buscado há menos de 10 minutos
// (a menos que forcar) e, sem internet ou com erro, devolve o que ficou guardado com o motivo.
func (App) Conquistas(id int64, forcar *bool) (VistaConquistas, error) {
	return conquistasDoJogo(id, forcar != nil && *forcar, achievements.NetHTTP{}, int64(agora()))
}

func conquistasDoJogo(id int64, forcar bool, http achievements.HTTP, agora int64) (VistaConquistas, error) {
	const validade = 600
	lib, err := abrirBiblioteca()
	if err != nil {
		return VistaConquistas{}, err
	}
	defer lib.Close()
	game, err := lib.Get(id)
	if err != nil {
		return VistaConquistas{}, err
	}
	var guardado *achievements.Set
	var guardadoEm int64
	cache, err := lib.AchievementsCache(id)
	if err != nil {
		return VistaConquistas{}, err
	}
	if cache != nil {
		var set achievements.Set
		if json.Unmarshal([]byte(cache.JSON), &set) == nil {
			guardado, guardadoEm = &set, cache.FetchedAt
		}
	}
	fresco := guardado != nil && !forcar && agora-guardadoEm < validade
	// O número da loja já basta; os outros jogos podem precisar da busca pela internet.
	steamApp := appDaSteam(game)
	if steamApp == nil && !fresco {
		if steamApp, err = idSteamDoJogo(lib, game); err != nil {
			return VistaConquistas{}, err
		}
	}
	local, err := conquistasLocais(lib, steamApp)
	if err != nil {
		return VistaConquistas{}, err
	}
	if fresco {
		if local != nil && guardado.Juntar(*local) {
			if err := guardarConquistas(lib, id, *guardado, guardadoEm); err != nil {
				return VistaConquistas{}, err
			}
		}
		return novaVista(*guardado, guardadoEm, true, nil), nil
	}
	chave := ""
	if v, err := lib.Setting("steam_api_key"); err != nil {
		return VistaConquistas{}, err
	} else if v != nil {
		chave = *v
	}
	steamID := ""
	if v, err := lib.Setting("steam_id"); err != nil {
		return VistaConquistas{}, err
	} else if v != nil && strings.TrimSpace(*v) != "" {
		steamID = *v
	} else if local := localSteamID(); local != nil {
		steamID = *local
	}
	jogo := achievements.GameRef{SteamAppID: steamApp}
	// Sem chave (o normal), lê o perfil público da Steam. A chave antiga, se existir, ainda é usada.
	var provedor achievements.Provider
	if strings.TrimSpace(chave) == "" {
		provedor = achievements.CommunityProvider{SteamID: steamID, HTTP: http}
	} else {
		provedor = achievements.SteamProvider{APIKey: chave, SteamID: steamID, HTTP: http}
	}
	set, err := provedor.Fetch(jogo)
	if local != nil {
		if err == nil {
			set.Juntar(*local)
		} else {
			// Perfil privado, sem conta configurada ou sem internet: vale o que a Steam guardou neste PC.
			set, err = *local, nil
			set.ComRaridade(http, *steamApp)
			if guardado != nil {
				semRaridade := *guardado
				semRaridade.Achievements = slices.Clone(guardado.Achievements)
				for i := range semRaridade.Achievements {
					// O guardado pode ser de outra conta: dele só interessa a raridade.
					semRaridade.Achievements[i].Unlocked = false
				}
				set.Juntar(semRaridade)
			}
		}
	}
	if err != nil {
		if guardado != nil {
			aviso := err.Error()
			return novaVista(*guardado, guardadoEm, true, &aviso), nil
		}
		return VistaConquistas{}, err
	}
	if err := guardarConquistas(lib, id, set, agora); err != nil {
		return VistaConquistas{}, err
	}
	var aviso *string
	if !set.ProgressKnown {
		msg := achievements.ErrPrivateProfile.Error()
		aviso = &msg
	}
	return novaVista(set, agora, false, aviso), nil
}

func guardarConquistas(lib *library.Library, id int64, set achievements.Set, em int64) error {
	bruto, err := json.Marshal(set)
	if err != nil {
		return err
	}
	return lib.SaveAchievements(id, string(bruto), em)
}

// appDaSteam é o número do jogo importado da Steam; nil nos demais.
func appDaSteam(game library.Game) *uint64 {
	if game.Store == nil || game.Store.Name != lojas.Steam {
		return nil
	}
	id, err := strconv.ParseUint(game.Store.ID, 10, 64)
	if err != nil {
		return nil
	}
	return &id
}

type leituraLocal struct {
	marca string
	set   achievements.Set
	ok    bool
}

var locais = struct {
	sync.Mutex
	lidos map[string]leituraLocal
}{lidos: map[string]leituraLocal{}}

// conquistasLocais lê o que a Steam guardou neste PC. Só abre os arquivos de novo quando eles mudam.
// Não vale quando o usuário escolheu ver as conquistas de outra conta.
func conquistasLocais(lib *library.Library, app *uint64) (*achievements.Set, error) {
	raiz := raizSteam()
	id64, conta := contaSteamLocal()
	if app == nil || raiz == "" || conta == "" {
		return nil, nil
	}
	if v, err := lib.Setting("steam_id"); err != nil {
		return nil, err
	} else if v != nil && strings.TrimSpace(*v) != "" && strings.TrimSpace(*v) != id64 {
		return nil, nil
	}
	lista, progresso := achievements.ArquivosLocais(raiz, conta, *app)
	marca := ""
	for _, p := range []string{lista, progresso} {
		info, err := os.Stat(p)
		if err != nil {
			return nil, nil
		}
		marca += fmt.Sprint(info.Size(), info.ModTime().UnixNano(), ";")
	}
	locais.Lock()
	defer locais.Unlock()
	l, ok := locais.lidos[progresso]
	if !ok || l.marca != marca {
		l = leituraLocal{marca: marca}
		l.set, l.ok = achievements.Local(raiz, conta, *app)
		locais.lidos[progresso] = l
	}
	if !l.ok {
		return nil, nil
	}
	set := l.set
	set.Achievements = slices.Clone(l.set.Achievements)
	return &set, nil
}

// ResumoConquistas é o progresso guardado de um jogo, para as telas que mostram vários de uma vez.
type ResumoConquistas struct {
	ID            int64 `json:"id"`
	Unlocked      int   `json:"unlocked"`
	Total         int   `json:"total"`
	ProgressKnown bool  `json:"progress_known"`
	FetchedAt     int64 `json:"fetched_at"`
	// Recentes traz as últimas desbloqueadas com data conhecida, da mais nova para a mais antiga.
	Recentes []achievements.Achievement `json:"recentes"`
	// Proxima é a bloqueada que mais jogadores já têm, sem contar as ocultas.
	Proxima *achievements.Achievement `json:"proxima"`
}

const maximoRecentes = 6

// ResumosConquistas lê só o que já está neste PC, no app ou na Steam, e guarda no app o que a Steam
// tiver de novo. Não usa a rede.
func (App) ResumosConquistas() ([]ResumoConquistas, error) {
	lib, err := abrirBiblioteca()
	if err != nil {
		return nil, err
	}
	defer lib.Close()
	jogos, err := lib.List()
	if err != nil {
		return nil, err
	}
	resumos := []ResumoConquistas{}
	for _, g := range jogos {
		cache, err := lib.AchievementsCache(g.ID)
		if err != nil {
			return nil, err
		}
		var set achievements.Set
		var em int64
		local, err := conquistasLocais(lib, appDaSteam(g))
		if err != nil {
			return nil, err
		}
		if cache != nil && json.Unmarshal([]byte(cache.JSON), &set) == nil {
			em = cache.FetchedAt
			if local != nil {
				if set.Juntar(*local) {
					if err := guardarConquistas(lib, g.ID, set, em); err != nil {
						return nil, err
					}
				}
			}
		} else if local != nil {
			// Sem data de consulta: a interface ainda busca a raridade pela internet.
			set = *local
			if err := guardarConquistas(lib, g.ID, set, 0); err != nil {
				return nil, err
			}
		} else {
			continue
		}
		recentes := []achievements.Achievement{}
		var proxima *achievements.Achievement
		for i, a := range set.Achievements {
			if a.Unlocked && a.UnlockTime != nil {
				recentes = append(recentes, a)
			}
			if !a.Unlocked && !a.Hidden && (proxima == nil || a.Percent != nil && (proxima.Percent == nil || *a.Percent > *proxima.Percent)) {
				proxima = &set.Achievements[i]
			}
		}
		sort.SliceStable(recentes, func(i, j int) bool { return *recentes[i].UnlockTime > *recentes[j].UnlockTime })
		soma := set.Summary()
		resumos = append(resumos, ResumoConquistas{
			ID: g.ID, Unlocked: soma.Unlocked, Total: soma.Total, ProgressKnown: set.ProgressKnown, FetchedAt: em,
			Recentes: recentes[:min(len(recentes), maximoRecentes)],
			Proxima:  proxima,
		})
	}
	return resumos, nil
}
