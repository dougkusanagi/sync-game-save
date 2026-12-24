package perfil

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"

	"sync-game-save/internal/core"
)

const (
	formato        = 1
	tamanhoMaximo  = 32 << 20
	segundosMaximo = 100 * 365 * 24 * 3600
)

// PC identifica um computador. O nome pode mudar; o ID, não.
type PC struct {
	ID   string `json:"id"`
	Nome string `json:"nome"`
}

type Tempo struct {
	Jogo     string `json:"jogo"`
	PC       string `json:"pc"`
	Segundos int64  `json:"segundos"`
}

// Dados é tudo o que um PC conhece, inclusive o que recebeu dos outros.
type Dados struct {
	Tempos []Tempo `json:"tempos"`
	Itens  []Item  `json:"itens"`
}

type arquivo struct {
	Formato int `json:"formato"`
	PC      PC  `json:"pc"`
	Dados
}

func (p *Perfil) dados() (Dados, error) {
	d := Dados{Tempos: []Tempo{}}
	linhas, err := p.db.Query("SELECT jogo,pc,segundos FROM tempos ORDER BY jogo,pc")
	if err != nil {
		return d, err
	}
	defer linhas.Close()
	for linhas.Next() {
		var t Tempo
		if err := linhas.Scan(&t.Jogo, &t.PC, &t.Segundos); err != nil {
			return d, err
		}
		d.Tempos = append(d.Tempos, t)
	}
	if err := linhas.Err(); err != nil {
		return d, err
	}
	linhas.Close()
	d.Itens, err = lerItens(p.db, "")
	return d, err
}

// juntar acrescenta o que veio de um arquivo. Repetir ou trocar a ordem não muda o resultado: o tempo de
// cada PC só cresce, e cada item fica com a alteração mais recente.
func (p *Perfil) juntar(d Dados) error {
	return p.transacao(func(tx *sql.Tx) error {
		for _, t := range d.Tempos {
			if _, err := tx.Exec("INSERT INTO tempos(jogo,pc,segundos) VALUES(?,?,?) ON CONFLICT(jogo,pc) DO UPDATE SET segundos=MAX(segundos,excluded.segundos)", t.Jogo, t.PC, t.Segundos); err != nil {
				return err
			}
		}
		for _, i := range d.Itens {
			if err := juntarItem(tx, i); err != nil {
				return err
			}
		}
		return nil
	})
}

var errFormatoNovo = errors.New("arquivo de uma versão mais nova do app")

// lerArquivo confere o conteúdo antes de usá-lo: o serviço de nuvem pode entregar um arquivo pela
// metade, e qualquer programa pode escrever na pasta.
func lerArquivo(caminho string) (arquivo, error) {
	var a arquivo
	f, err := os.Open(caminho)
	if err != nil {
		return a, err
	}
	defer f.Close()
	bruto, err := io.ReadAll(io.LimitReader(f, tamanhoMaximo+1))
	if err != nil {
		return a, err
	}
	if len(bruto) > tamanhoMaximo {
		return a, errors.New("arquivo grande demais")
	}
	var cabecalho struct {
		Formato int `json:"formato"`
	}
	if err := json.Unmarshal(bruto, &cabecalho); err != nil {
		return a, err
	}
	if cabecalho.Formato > formato {
		return a, errFormatoNovo
	}
	if err := json.Unmarshal(bruto, &a); err != nil {
		return a, err
	}
	if a.Formato != formato || a.PC.ID == "" {
		return a, errors.New("faltam dados no arquivo")
	}
	for _, t := range a.Tempos {
		if t.Jogo == "" || t.PC == "" || t.Segundos < 0 || t.Segundos > segundosMaximo {
			return a, fmt.Errorf("tempo de jogo inválido em %q", t.Jogo)
		}
	}
	for _, i := range a.Itens {
		if i.Jogo == "" || i.Tipo == "" || i.Chave == "" || i.PC == "" || i.AlteradoEm < 0 {
			return a, fmt.Errorf("item inválido em %q", i.Jogo)
		}
	}
	return a, nil
}

// Situacao é o resultado de uma passada pela pasta.
type Situacao struct {
	// PCs são os nomes dos computadores encontrados, este em primeiro lugar.
	PCs []string
	// Ilegiveis são arquivos que ainda não puderam ser lidos; Novos, os de uma versão mais nova do app.
	Ilegiveis, Novos []string
	// Mudou indica que chegou algo que este PC não conhecia.
	Mudou bool
}

// Sincronizar junta os arquivos de todos os PCs e grava o deste. Cada PC só grava o próprio arquivo, e as
// cópias de conflito do serviço de nuvem entram como qualquer outro.
func (p *Perfil) Sincronizar(pasta string, eu PC) (Situacao, error) {
	s := Situacao{PCs: []string{eu.Nome}}
	antes, err := p.dados()
	if err != nil {
		return s, err
	}
	if err := os.MkdirAll(pasta, 0755); err != nil {
		return s, err
	}
	entradas, err := os.ReadDir(pasta)
	if err != nil {
		return s, err
	}
	meu := eu.ID + ".json"
	var gravado *arquivo
	vistos := map[string]bool{eu.ID: true}
	for _, e := range entradas {
		if e.IsDir() || !strings.EqualFold(filepath.Ext(e.Name()), ".json") {
			continue
		}
		a, err := lerArquivo(filepath.Join(pasta, e.Name()))
		if errors.Is(err, errFormatoNovo) {
			s.Novos = append(s.Novos, e.Name())
			continue
		}
		if err != nil {
			// O próprio arquivo ilegível é refeito abaixo.
			if e.Name() != meu {
				s.Ilegiveis = append(s.Ilegiveis, e.Name())
			}
			continue
		}
		if err := p.juntar(a.Dados); err != nil {
			return s, err
		}
		if e.Name() == meu {
			gravado = &a
		}
		if !vistos[a.PC.ID] {
			vistos[a.PC.ID] = true
			s.PCs = append(s.PCs, a.PC.Nome)
		}
	}
	depois, err := p.dados()
	if err != nil {
		return s, err
	}
	s.Mudou = !reflect.DeepEqual(antes, depois)
	novo := arquivo{Formato: formato, PC: eu, Dados: depois}
	// Uma versão antiga do app não apaga o que uma mais nova gravou neste PC.
	if slices.Contains(s.Novos, meu) || gravado != nil && reflect.DeepEqual(*gravado, novo) {
		return s, nil
	}
	bruto, err := json.MarshalIndent(novo, "", "  ")
	if err != nil {
		return s, err
	}
	return s, core.WriteFileAtomic(filepath.Join(pasta, meu), bruto)
}
