package main

import (
	"strings"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"sync-game-save/internal/library"
)

// chaveTelaCheia guarda se o app abre em tela cheia neste PC.
const chaveTelaCheia = "open_fullscreen"

var (
	janela *application.WebviewWindow
	// telaCheiaAoMostrar vale quando o app nasce na bandeja: a tela cheia espera a janela aparecer.
	telaCheiaAoMostrar atomic.Bool
	// maximizarAoMostrar faz o mesmo com a janela maximizada, que é como o app abre.
	maximizarAoMostrar atomic.Bool
	// escondidaNaBandeja existe porque o WebView pode se dizer visível mesmo com a janela escondida.
	escondidaNaBandeja atomic.Bool
)

func abreEmTelaCheia(lib *library.Library) (bool, error) {
	v, err := lib.Setting(chaveTelaCheia)
	return v != nil && *v == "1", err
}

// iniciarTela registra a janela e avisa a interface sempre que a tela cheia muda.
func iniciarTela(app *application.App, win *application.WebviewWindow) {
	janela = win
	win.OnWindowEvent(events.Common.WindowFullscreen, func(*application.WindowEvent) { app.Event.Emit("tela-cheia", true) })
	win.OnWindowEvent(events.Common.WindowUnFullscreen, func(*application.WindowEvent) { app.Event.Emit("tela-cheia", false) })
}

func querTelaCheia() bool {
	lib, err := abrirBiblioteca()
	if err != nil {
		return false
	}
	defer lib.Close()
	ligada, err := abreEmTelaCheia(lib)
	return err == nil && ligada
}

func (App) DefinirTelaCheia(ligar bool) {
	if janela == nil {
		return
	}
	if ligar {
		janela.Fullscreen()
	} else {
		janela.UnFullscreen()
	}
}

func (App) DefinirAbrirEmTelaCheia(ligar bool) error {
	lib, err := abrirBiblioteca()
	if err != nil {
		return err
	}
	defer lib.Close()
	valor := "0"
	if ligar {
		valor = "1"
	}
	return lib.SetSetting(chaveTelaCheia, valor)
}

// trazerDeVolta devolve o foco ao app depois que o jogo fecha: sempre em tela cheia e, em janela, só se
// o launcher da loja que abriu o jogo ficou na frente. Se o usuário minimizou o app ou está em outro
// programa, o app não interrompe o que ele estiver fazendo.
func trazerDeVolta(pelaLoja bool) {
	if janela == nil || escondidaNaBandeja.Load() || !janela.IsVisible() || janela.IsMinimised() {
		return
	}
	if janela.IsFullscreen() || pelaLoja && lojaEmPrimeiroPlano() {
		liberarPrimeiroPlano()
		janela.Focus()
	}
}

func nomeDoPrograma(exe string) string {
	return strings.ToLower(exe[strings.LastIndexAny(exe, `/\`)+1:])
}

// programaDeLoja diz se o executável é de um launcher, inclusive o processo que desenha as janelas dele.
func programaDeLoja(exe string) bool {
	switch nomeDoPrograma(exe) {
	case "steam.exe", "steamwebhelper.exe", "epicgameslauncher.exe", "epicwebhelper.exe":
		return true
	}
	return false
}

// NaBandeja diz à interface, que acabou de carregar, se a janela está escondida.
func (App) NaBandeja() bool { return escondidaNaBandeja.Load() }

// mudarBandeja avisa a interface quando a janela some na bandeja ou volta, para o som acompanhar.
func mudarBandeja(escondida bool) {
	escondidaNaBandeja.Store(escondida)
	if app := application.Get(); app != nil {
		app.Event.Emit("na-bandeja", escondida)
	}
}

func mostrarJanela(win *application.WebviewWindow) {
	win.Show()
	win.UnMinimise()
	if maximizarAoMostrar.Swap(false) {
		win.Maximise()
	}
	if telaCheiaAoMostrar.Swap(false) {
		win.Fullscreen()
	}
	win.Focus()
	mudarBandeja(false)
}
