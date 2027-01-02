package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"sync-game-save/internal/core"
)

const (
	intervaloNuvem = 5 * time.Minute
	// nuvemParada é quanto o problema precisa durar: ao ligar o PC, o serviço demora a abrir e a enviar.
	nuvemParada = 20 * time.Minute
	// envioNormal é o tempo para um arquivo novo subir sem que isso conte como problema.
	envioNormal = 10 * time.Minute
)

type situacaoArquivo int

const (
	arquivoSemServico situacaoArquivo = iota // O Windows não sabe de nenhum serviço de nuvem para ele.
	arquivoPendente
	arquivoEnviado
)

// vigiaNuvem percebe quando os arquivos ficam neste PC sem chegar à nuvem.
type vigiaNuvem struct {
	mu       sync.Mutex
	problema string
	desde    time.Time
	alerta   string
}

var envioNuvem vigiaNuvem

func (v *vigiaNuvem) alertaAtual() string {
	v.mu.Lock()
	defer v.mu.Unlock()
	return v.alerta
}

// anotar recebe o problema visto agora e devolve se o alerta mudou.
func (v *vigiaNuvem) anotar(problema string, agora time.Time) bool {
	v.mu.Lock()
	defer v.mu.Unlock()
	if problema != v.problema {
		v.problema, v.desde = problema, agora
	}
	alerta := ""
	if problema != "" && agora.Sub(v.desde) >= nuvemParada {
		alerta = problema
	}
	mudou := alerta != v.alerta
	v.alerta = alerta
	return mudou
}

// servicoDaPasta reconhece o serviço de nuvem pelo caminho. Sem certeza, devolve vazio e o app não alerta.
func servicoDaPasta(pasta string) (nome, programa string) {
	p := strings.ToLower(filepath.ToSlash(pasta)) + "/"
	for _, chave := range []string{"OneDrive", "OneDriveConsumer", "OneDriveCommercial"} {
		if raiz := os.Getenv(chave); raiz != "" && strings.HasPrefix(p, strings.ToLower(filepath.ToSlash(raiz))+"/") {
			return "OneDrive", "onedrive.exe"
		}
	}
	switch {
	case strings.Contains(p, "/dropbox/"):
		return "Dropbox", "dropbox.exe"
	case strings.Contains(p, "/google drive/"), strings.Contains(p, "/my drive/"), strings.Contains(p, "/meu drive/"):
		return "Google Drive", "googledrivefs.exe"
	}
	return "", ""
}

// problemaNaNuvem descreve o que impede os saves de saírem deste PC, ou devolve vazio.
func problemaNaNuvem(pasta string, aberto func(string) (bool, error), situacao func(string) situacaoArquivo) string {
	nome, programa := servicoDaPasta(pasta)
	if nome != "" {
		if ok, err := aberto(programa); err == nil && !ok {
			return "O " + nome + " não está aberto neste PC. Os saves ficam guardados aqui, mas não chegam aos outros PCs. Abra o " + nome + " para voltar a enviar."
		}
	}
	if nome == "" {
		nome = "serviço de nuvem"
	}
	enviados, pendentes := 0, 0
	_ = filepath.WalkDir(filepath.Join(pasta, "SyncGameSave"), func(p string, e fs.DirEntry, err error) error {
		if err != nil || e.IsDir() {
			return nil
		}
		// Arquivos recém-gravados, como a trava de um jogo aberto, ainda estão no prazo.
		if info, err := e.Info(); err != nil || time.Since(info.ModTime()) < envioNormal {
			return nil
		}
		switch situacao(p) {
		case arquivoEnviado:
			enviados++
		case arquivoPendente:
			pendentes++
		case arquivoSemServico:
			// Um arquivo novo que o serviço ainda não assumiu aparece assim. Só conta se ele cuida dos demais.
			pendentes++
		}
		return nil
	})
	if enviados == 0 || pendentes == 0 {
		return ""
	}
	return "O " + nome + " não está enviando os saves: eles estão neste PC, mas ainda não chegaram à nuvem. Veja no " + nome + " se ele está pausado, sem espaço ou pedindo login."
}

func programaAberto(nome string) (bool, error) {
	procs, err := core.ListProcesses()
	if err != nil {
		return false, err
	}
	for _, p := range procs {
		if nomeDoPrograma(p.Executable) == nome {
			return true, nil
		}
	}
	return false, nil
}

func conferirNuvem(agora time.Time) bool {
	lib, err := abrirBiblioteca()
	if err != nil {
		return false
	}
	pasta, err := lib.Setting("sync_dir")
	lib.Close()
	if err != nil {
		return false
	}
	problema := ""
	if pasta != nil {
		// Sem a pasta, o aviso é outro e já existe.
		if info, err := os.Stat(*pasta); err == nil && info.IsDir() {
			problema = problemaNaNuvem(*pasta, programaAberto, situacaoNaNuvem)
		}
	}
	return envioNuvem.anotar(problema, agora)
}

func vigiarNuvem() {
	for {
		if conferirNuvem(time.Now()) {
			if alerta := envioNuvem.alertaAtual(); alerta != "" {
				registrar(pastaDados(), "AVISO", "nuvem: %s", alerta)
				avisar("Sync Game Save", alerta)
			}
			if app := application.Get(); app != nil {
				app.Event.Emit("perfil-mudou", true)
			}
		}
		time.Sleep(intervaloNuvem)
	}
}
