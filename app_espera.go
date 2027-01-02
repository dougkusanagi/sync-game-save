package main

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"sync-game-save/internal/core"
	"sync-game-save/internal/library"
	"sync-game-save/internal/lojas"
)

const (
	// respostaPendente evita avisar das perguntas que a própria Steam responde em seguida.
	respostaPendente = 3 * time.Second
	// demoraDaLoja é quando a espera deixa de ser normal, mesmo sem saber o motivo.
	demoraDaLoja = 45 * time.Second
)

var (
	esperasMu sync.Mutex
	esperas   = map[int64]func(){}
)

// esperarLoja registra a espera pelo jogo, para CancelarEspera poder encerrá-la.
func esperarLoja(id int64) (<-chan struct{}, func()) {
	c := make(chan struct{})
	esperasMu.Lock()
	esperas[id] = sync.OnceFunc(func() { close(c) })
	esperasMu.Unlock()
	return c, func() {
		esperasMu.Lock()
		delete(esperas, id)
		esperasMu.Unlock()
	}
}

// CancelarEspera desiste de esperar a loja abrir o jogo. Devolve false se não havia espera. A loja
// continua com o pedido: o app não consegue desfazê-lo.
func (App) CancelarEspera(id int64) bool {
	esperasMu.Lock()
	defer esperasMu.Unlock()
	cancelar := esperas[id]
	if cancelar != nil {
		cancelar()
	}
	return cancelar != nil
}

// MostrarLoja traz a janela da loja do jogo para a frente, ou a abre se não houver nenhuma.
func (App) MostrarLoja(id int64) error {
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	game, err := lib.Get(id)
	if err != nil || game.Store == nil {
		return err
	}
	steam := game.Store.Name == lojas.Steam
	liberarPrimeiroPlano()
	ok, err := core.FocusPrograms(func(exe string) bool {
		return programaDeLoja(exe) && strings.HasPrefix(nomeDoPrograma(exe), "steam") == steam
	})
	if ok && err == nil {
		return nil
	}
	if steam {
		return abrirPeloSistema("steam://open/main")
	}
	return abrirPeloSistema("com.epicgames.launcher://")
}

// avisarEspera devolve a função que, a cada segundo de espera, diz à interface o que está acontecendo:
// "abrindo", "loja_espera" (a Steam fez uma pergunta) ou "loja_demora" (o motivo não é conhecido).
func avisarEspera(l library.Store, emit func(string)) func(time.Duration) {
	atual := "abrindo"
	diario := diarioSteam{}
	if l.Name == lojas.Steam {
		if raiz := raizSteam(); raiz != "" {
			diario = novoDiarioSteam(filepath.Join(raiz, "logs", "console_log.txt"), l.ID)
		}
	}
	return func(passou time.Duration) {
		novo := "abrindo"
		if diario.esperandoResposta(time.Now()) {
			novo = "loja_espera"
		} else if passou >= demoraDaLoja {
			novo = "loja_demora"
		}
		if novo != atual {
			atual = novo
			emit(novo)
		}
	}
}

// diarioSteam lê o que a Steam anota ao abrir um jogo. O formato não é documentado: se mudar, o app só
// deixa de reconhecer a pergunta e cai no aviso de demora.
type diarioSteam struct {
	arquivo, marca string
	lido           int64
	resto          string
	pergunta       time.Time
}

func novoDiarioSteam(arquivo, appid string) diarioSteam {
	d := diarioSteam{arquivo: arquivo, marca: "GameAction [AppID " + appid + ","}
	// Só interessa o que a Steam anotar a partir de agora.
	if info, err := os.Stat(arquivo); err == nil {
		d.lido = info.Size()
	}
	return d
}

func (d *diarioSteam) esperandoResposta(agora time.Time) bool {
	if d.arquivo == "" {
		return false
	}
	for _, linha := range d.linhasNovas() {
		if !strings.Contains(linha, d.marca) {
			continue
		}
		if !strings.Contains(linha, "waiting for user response") {
			d.pergunta = time.Time{}
		} else if d.pergunta.IsZero() {
			d.pergunta = agora
		}
	}
	return !d.pergunta.IsZero() && agora.Sub(d.pergunta) >= respostaPendente
}

func (d *diarioSteam) linhasNovas() []string {
	f, err := os.Open(d.arquivo)
	if err != nil {
		return nil
	}
	defer f.Close()
	// A Steam recomeça o arquivo quando ele cresce demais.
	if info, err := f.Stat(); err == nil && info.Size() < d.lido {
		d.lido, d.resto = 0, ""
	}
	if _, err := f.Seek(d.lido, io.SeekStart); err != nil {
		return nil
	}
	dados, err := io.ReadAll(io.LimitReader(f, 4<<20))
	if err != nil {
		return nil
	}
	d.lido += int64(len(dados))
	linhas := strings.Split(d.resto+string(dados), "\n")
	// A última linha pode estar pela metade.
	d.resto = linhas[len(linhas)-1]
	return linhas[:len(linhas)-1]
}
