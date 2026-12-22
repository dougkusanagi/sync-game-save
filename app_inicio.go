package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	// argBandeja abre o app sem mostrar a janela, só com o ícone na bandeja.
	argBandeja = "--bandeja"
	// idInicio é o nome do registro de inicialização; o desinstalador (project.nsi) usa o mesmo.
	idInicio = "sync-game-save"
)

// instanciaUnica avisa o app que já está aberto em vez de abrir outro. O ID depende da pasta de
// dados, para os testes com SGS_DATA_DIR não encontrarem o app do usuário.
func instanciaUnica(mostrar func()) *application.SingleInstanceOptions {
	soma := sha256.Sum256([]byte(pastaDados()))
	return &application.SingleInstanceOptions{
		UniqueID:               "com.syncgamesave.app.d" + hex.EncodeToString(soma[:6]),
		OnSecondInstanceLaunch: func(application.SecondInstanceData) { mostrar() },
	}
}

func iniciaComSistema() bool {
	app := application.Get()
	if app == nil {
		return false
	}
	ligado, err := app.Autostart.IsEnabled()
	return err == nil && ligado
}

// DefinirIniciarComSistema liga ou desliga a abertura junto com o sistema, direto na bandeja.
func (App) DefinirIniciarComSistema(ligar bool) error {
	app := application.Get()
	if app == nil {
		return errors.New("A abertura com o sistema não está disponível agora.")
	}
	var err error
	if ligar {
		err = app.Autostart.EnableWithOptions(application.AutostartOptions{Identifier: idInicio, Arguments: []string{argBandeja}})
	} else {
		err = app.Autostart.Disable()
	}
	if err != nil {
		return errors.New("Não consegui mudar a abertura com o sistema. Confira as permissões da sua conta e tente de novo.")
	}
	return nil
}
