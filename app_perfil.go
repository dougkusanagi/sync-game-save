package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/wailsapp/wails/v3/pkg/application"

	"sync-game-save/internal/library"
	"sync-game-save/internal/perfil"
)

// EstadoPerfil resume a última passada do perfil pela pasta de sincronização.
type EstadoPerfil struct {
	// PCs são os computadores com dados na pasta, este em primeiro lugar.
	PCs []string `json:"pcs"`
	// Problema é o que o usuário precisa saber, vazio quando está tudo certo.
	Problema string `json:"problema"`
}

var (
	// perfilMu evita que a tela, o vigia e o fim de uma partida mexam no perfil ao mesmo tempo.
	perfilMu     sync.Mutex
	ultimoPerfil = EstadoPerfil{PCs: []string{}}
	falhaPerfil  string
	situacaoMu   sync.Mutex
)

func estadoPerfil() EstadoPerfil {
	situacaoMu.Lock()
	defer situacaoMu.Unlock()
	return ultimoPerfil
}

// registrarFalhaPerfil anota no registro só quando a falha muda: ela pode se repetir a cada minuto.
func registrarFalhaPerfil(dados string, err error) {
	situacaoMu.Lock()
	defer situacaoMu.Unlock()
	texto := ""
	if err != nil {
		texto = err.Error()
	}
	if texto != "" && texto != falhaPerfil {
		registrar(dados, "ERRO", "perfil: %s", texto)
	}
	falhaPerfil = texto
}

const chavePerfilPC = "perfil_pc"

// identidadePC devolve o ID deste PC no perfil. Se a pasta de dados foi copiada para outro computador, o
// nome da máquina não confere e o PC novo recebe um ID próprio; sem isso, os dois disputariam o mesmo.
func identidadePC(lib *library.Library) (perfil.PC, error) {
	nome, err := nomePC(lib)
	if err != nil {
		return perfil.PC{}, err
	}
	var guardado struct {
		ID      string `json:"id"`
		Maquina string `json:"maquina"`
	}
	v, err := lib.Setting(chavePerfilPC)
	if err != nil {
		return perfil.PC{}, err
	}
	if v != nil {
		_ = json.Unmarshal([]byte(*v), &guardado)
	}
	if maquina := nomePCPadrao(); uuid.Validate(guardado.ID) != nil || guardado.Maquina != maquina {
		guardado.ID, guardado.Maquina = uuid.NewString(), maquina
		bruto, err := json.Marshal(guardado)
		if err != nil {
			return perfil.PC{}, err
		}
		if err := lib.SetSetting(chavePerfilPC, string(bruto)); err != nil {
			return perfil.PC{}, err
		}
	}
	return perfil.PC{ID: guardado.ID, Nome: nome}, nil
}

// chaveNoPerfil identifica o jogo como os saves já fazem: pela pasta dele na nuvem.
func chaveNoPerfil(lib *library.Library, g library.Game) (string, error) {
	pasta, err := pastaNaNuvem(lib, g)
	return strings.ToLower(pasta), err
}

// abrirPerfil abre o perfil já com o tempo registrado na biblioteca deste PC. Exige perfilMu.
func abrirPerfil(dados string, lib *library.Library) (*perfil.Perfil, perfil.PC, error) {
	pc, err := identidadePC(lib)
	if err != nil {
		return nil, pc, err
	}
	jogos, err := lib.List()
	if err != nil {
		return nil, pc, err
	}
	lista := make([]perfil.Jogo, 0, len(jogos))
	for _, g := range jogos {
		chave, err := chaveNoPerfil(lib, g)
		if err != nil {
			return nil, pc, err
		}
		lista = append(lista, perfil.Jogo{ID: g.ID, Chave: chave, Segundos: g.PlaytimeSecs})
	}
	p, err := perfil.Abrir(filepath.Join(dados, "perfil.db"))
	if err != nil {
		return nil, pc, err
	}
	if err := p.Conciliar(pc.ID, lista); err != nil {
		p.Fechar()
		return nil, pc, err
	}
	return p, pc, nil
}

func conciliarPerfil(dados string, lib *library.Library) {
	perfilMu.Lock()
	defer perfilMu.Unlock()
	p, _, err := abrirPerfil(dados, lib)
	if err == nil {
		err = p.Fechar()
	}
	registrarFalhaPerfil(dados, err)
}

// listarComTempoTotal troca o tempo deste PC pelo de todos. Se o perfil falhar, a biblioteca continua
// abrindo, com o tempo deste PC.
func listarComTempoTotal(dados string, lib *library.Library) ([]library.Game, error) {
	jogos, err := lib.List()
	if err != nil {
		return nil, err
	}
	perfilMu.Lock()
	defer perfilMu.Unlock()
	err = func() error {
		p, _, err := abrirPerfil(dados, lib)
		if err != nil {
			return err
		}
		defer p.Fechar()
		tempos, err := p.Tempos()
		if err != nil {
			return err
		}
		for i := range jogos {
			chave, err := chaveNoPerfil(lib, jogos[i])
			if err != nil {
				return err
			}
			jogos[i].PlaytimeSecs = max(jogos[i].PlaytimeSecs, tempos[chave])
		}
		return nil
	}()
	registrarFalhaPerfil(dados, err)
	return jogos, nil
}

// sincronizarPerfil junta os dados de todos os PCs. Devolve se chegou algo novo de outro PC.
func sincronizarPerfil(dados string) bool {
	perfilMu.Lock()
	defer perfilMu.Unlock()
	estado := EstadoPerfil{PCs: []string{}}
	s, err := passarPerfil(dados)
	if s.PCs != nil {
		estado.PCs = s.PCs
	}
	falha := err
	switch {
	case errors.Is(err, errPastaIndisponivel):
		estado.Problema = "A pasta de sincronização não está disponível. O tempo de jogo fica neste PC e vai para a pasta quando ela voltar."
		// Um disco ou serviço desligado é normal: não vai ao registro.
		falha = nil
	case err != nil:
		estado.Problema = "Não consegui guardar o tempo de jogo na pasta de sincronização. O app tenta de novo a cada minuto; se continuar, abra a pasta de registros para ver o motivo."
	case len(s.Novos) > 0:
		estado.Problema = "Outro PC usa uma versão mais nova do app. Atualize o app neste PC para somar o tempo de jogo dele."
		falha = fmt.Errorf("arquivos de uma versão mais nova: %s", strings.Join(s.Novos, ", "))
	case len(s.Ilegiveis) > 0:
		estado.Problema = "Ainda não consegui ler os dados de outro PC. O serviço de nuvem pode estar baixando o arquivo; o app tenta de novo a cada minuto."
		falha = fmt.Errorf("arquivos que não consegui ler: %s", strings.Join(s.Ilegiveis, ", "))
	}
	registrarFalhaPerfil(dados, falha)
	situacaoMu.Lock()
	ultimoPerfil = estado
	situacaoMu.Unlock()
	return s.Mudou
}

var errPastaIndisponivel = errors.New("pasta de sincronização indisponível")

func passarPerfil(dados string) (perfil.Situacao, error) {
	var s perfil.Situacao
	lib, err := library.Open(filepath.Join(dados, "library.db"))
	if err != nil {
		return s, err
	}
	defer lib.Close()
	p, pc, err := abrirPerfil(dados, lib)
	if err != nil {
		return s, err
	}
	defer p.Fechar()
	syncDir, err := lib.Setting("sync_dir")
	if err != nil || syncDir == nil {
		return s, err
	}
	s.PCs = []string{pc.Nome}
	// Criar a pasta de novo esconderia que o disco ou o serviço de nuvem está desligado.
	if info, err := os.Stat(*syncDir); err != nil || !info.IsDir() {
		return s, errPastaIndisponivel
	}
	return p.Sincronizar(filepath.Join(*syncDir, "SyncGameSave", "perfil"), pc)
}

// vigiarPerfil junta os dados a cada minuto e avisa a interface quando chega algo de outro PC.
func vigiarPerfil() {
	for {
		if sincronizarPerfil(pastaDados()) {
			if app := application.Get(); app != nil {
				app.Event.Emit("perfil-mudou", true)
			}
		}
		time.Sleep(intervaloVigia)
	}
}
