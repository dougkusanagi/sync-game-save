package main

import (
	"embed"
	"log"
	"os"
	"path/filepath"
	"slices"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"sync-game-save/internal/gamepad"
)

//go:embed all:dist
var assets embed.FS

//go:embed build/tray.png
var iconeBandeja []byte

type App struct{}

const versaoApp = "2.10.1"

func (App) Versao() string { return versaoApp }

// opcoesWindows deixa a música começar sozinha: o WebView2 só liberaria o som depois de um clique ou
// tecla na janela, e as ações do controle não contam como gesto.
func opcoesWindows() application.WindowsOptions {
	o := opcoesWindowsTeste()
	o.AdditionalBrowserArgs = append(o.AdditionalBrowserArgs, "--autoplay-policy=no-user-gesture-required")
	return o
}

type JogoEstado struct {
	ID     int64  `json:"id"`
	Estado string `json:"estado"`
}

func init() {
	application.RegisterEvent[JogoEstado]("jogo-estado")
	application.RegisterEvent[gamepad.Output]("controle-acao")
	application.RegisterEvent[[]EstadoSave]("saves-estado")
	application.RegisterEvent[bool]("perfil-mudou")
	application.RegisterEvent[bool]("tela-cheia")
	application.RegisterEvent[bool]("na-bandeja")
}

func main() {
	arte := filepath.Join(pastaDados(), "art")
	_ = os.MkdirAll(arte, 0o755)

	// Fechar a janela só a esconde na bandeja. Sem a instância única, abrir o atalho de novo criaria
	// um segundo app, com outra bandeja e outra leitura do controle.
	var win *application.WebviewWindow
	app := application.New(application.Options{
		SingleInstance: instanciaUnica(func() {
			if win != nil {
				mostrarJanela(win)
			}
		}),
		Name:     "Sync Game Save",
		Windows:  opcoesWindows(),
		Services: []application.Service{application.NewService(&App{}), application.NewService(notificador)},
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: middlewareCapas(arte),
		},
		OnShutdown: func() { saindo = true },
	})

	naBandeja := slices.Contains(os.Args[1:], argBandeja)
	escondidaNaBandeja.Store(naBandeja)
	estadoInicial := application.WindowStateMaximised
	if posicaoInicialTeste() != application.WindowCentered {
		estadoInicial = application.WindowStateNormal // No E2E, maximizar traria a janela para a tela.
	} else if naBandeja {
		// Maximizar mostraria a janela: fica para quando ela sair da bandeja.
		estadoInicial = application.WindowStateNormal
		maximizarAoMostrar.Store(true)
	}
	if querTelaCheia() {
		if naBandeja {
			telaCheiaAoMostrar.Store(true)
		} else {
			estadoInicial = application.WindowStateFullscreen
		}
	}
	win = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "Sync Game Save", Width: 1280, Height: 720, URL: "/", X: posicaoJanelaTeste(), Y: posicaoJanelaTeste(), InitialPosition: posicaoInicialTeste(), Hidden: naBandeja, StartState: estadoInicial,
	})
	iniciarTela(app, win)
	win.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if !saindo {
			e.Cancel()
			win.Hide()
			mudarBandeja(true)
		}
	})

	menu := app.NewMenu()
	menu.Add("Abrir Sync Game Save").OnClick(func(*application.Context) { mostrarJanela(win) })
	menu.AddSeparator()
	menu.Add("Sair").OnClick(func(*application.Context) { saindo = true; app.Quit() })
	bandeja := app.SystemTray.New().SetIcon(iconeBandeja).SetMenu(menu).OnClick(func() { mostrarJanela(win) })
	bandeja.SetTooltip("Sync Game Save")

	iniciarAtualizador(app)
	iniciarControle(app, win)
	separarPartidasInterrompidas(pastaDados())
	iniciarTarefasEmSegundoPlano()

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

// iniciarControle lê o controle em segundo plano e envia as ações à interface. As ações só valem
// com a janela visível e em primeiro plano: um controle usado dentro de um jogo nunca deve clicar
// em "Remover" no launcher escondido. Sem suporte a controle, o app segue com teclado e mouse.
func iniciarControle(app *application.App, win *application.WebviewWindow) {
	src, err := gamepad.New()
	if err != nil {
		log.Printf("controle: %v", err)
		return
	}
	pronta := func() bool {
		return win.IsVisible() && !win.IsMinimised() && janelaEmPrimeiroPlano(win.NativeWindow(), win.IsFocused)
	}
	emitir := func(o gamepad.Output) { app.Event.Emit("controle-acao", o) }
	go gamepad.Loop(src, pronta, emitir, time.Now, make(chan struct{}), 8*time.Millisecond)
}
