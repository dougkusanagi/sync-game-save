// Package perfil guarda o que é do usuário e vale em qualquer PC: o tempo de jogo de cada PC e itens
// por jogo, como conquistas marcadas e notas. O banco fica em cada PC; a pasta de sincronização só
// recebe um arquivo por PC (ADR 0018).
package perfil

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"modernc.org/sqlite"
)

var migracoes = []string{
	`CREATE TABLE tempos(jogo TEXT NOT NULL, pc TEXT NOT NULL, segundos INTEGER NOT NULL, PRIMARY KEY(jogo,pc));
 CREATE TABLE itens(jogo TEXT NOT NULL, tipo TEXT NOT NULL, chave TEXT NOT NULL, valor TEXT NOT NULL, apagado INTEGER NOT NULL, alterado_em INTEGER NOT NULL, pc TEXT NOT NULL, PRIMARY KEY(jogo,tipo,chave));
 CREATE TABLE itens_anteriores(jogo TEXT NOT NULL, tipo TEXT NOT NULL, chave TEXT NOT NULL, valor TEXT NOT NULL, apagado INTEGER NOT NULL, alterado_em INTEGER NOT NULL, pc TEXT NOT NULL, PRIMARY KEY(jogo,tipo,chave,alterado_em,pc));
 CREATE TABLE vinculos(biblioteca_id INTEGER PRIMARY KEY, jogo TEXT NOT NULL, segundos INTEGER NOT NULL);`,
}

type Perfil struct{ db *sql.DB }

// Abrir abre o banco. Um arquivo danificado é guardado ao lado e dá lugar a um novo, que se completa
// com a biblioteca deste PC e com a pasta de sincronização.
func Abrir(caminho string) (*Perfil, error) {
	if err := os.MkdirAll(filepath.Dir(caminho), 0755); err != nil {
		return nil, err
	}
	p, err := abrir(caminho)
	var falha *sqlite.Error
	// SQLITE_CORRUPT e SQLITE_NOTADB.
	if errors.As(err, &falha) && (falha.Code()&0xff == 11 || falha.Code()&0xff == 26) {
		if err := os.Rename(caminho, fmt.Sprintf("%s.danificado-%d", caminho, time.Now().Unix())); err != nil {
			return nil, err
		}
		return abrir(caminho)
	}
	return p, err
}

func abrir(caminho string) (*Perfil, error) {
	db, err := sql.Open("sqlite", caminho)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	p := &Perfil{db}
	if err := p.migrar(); err != nil {
		db.Close()
		return nil, err
	}
	return p, nil
}

func (p *Perfil) Fechar() error { return p.db.Close() }

func (p *Perfil) migrar() error {
	if _, err := p.db.Exec("PRAGMA busy_timeout=5000"); err != nil {
		return err
	}
	var versao int
	if err := p.db.QueryRow("PRAGMA user_version").Scan(&versao); err != nil {
		return err
	}
	if versao > len(migracoes) {
		return fmt.Errorf("o perfil foi criado por uma versão mais nova do aplicativo (esquema %d)", versao)
	}
	for i := versao; i < len(migracoes); i++ {
		err := p.transacao(func(tx *sql.Tx) error {
			if _, err := tx.Exec(migracoes[i]); err != nil {
				return err
			}
			_, err := tx.Exec(fmt.Sprintf("PRAGMA user_version=%d", i+1))
			return err
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func (p *Perfil) transacao(fn func(*sql.Tx) error) error {
	tx, err := p.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// Jogo é um jogo da biblioteca deste PC. Chave é a pasta dele na nuvem, igual em todos os PCs.
type Jogo struct {
	ID       int64
	Chave    string
	Segundos int64
}

type vinculo struct {
	jogo     string
	segundos int64
}

// Conciliar leva para o perfil o tempo que a biblioteca deste PC registrou desde a última vez. Assim, o
// tempo não se perde se uma gravação falhar nem se uma versão antiga do app for usada por um período.
func (p *Perfil) Conciliar(pc string, jogos []Jogo) error {
	vinculos := map[int64]vinculo{}
	linhas, err := p.db.Query("SELECT biblioteca_id,jogo,segundos FROM vinculos")
	if err != nil {
		return err
	}
	defer linhas.Close()
	for linhas.Next() {
		var id int64
		var v vinculo
		if err := linhas.Scan(&id, &v.jogo, &v.segundos); err != nil {
			return err
		}
		vinculos[id] = v
	}
	if err := linhas.Err(); err != nil {
		return err
	}
	linhas.Close()

	return p.transacao(func(tx *sql.Tx) error {
		for _, j := range jogos {
			v, existe := vinculos[j.ID]
			delete(vinculos, j.ID)
			// O tempo de um jogo nunca diminui: este é outro jogo com o id de um removido.
			existe = existe && j.Segundos >= v.segundos
			if existe && v.jogo == j.Chave && v.segundos == j.Segundos {
				continue
			}
			if existe && v.jogo != j.Chave {
				if err := mudarChave(tx, pc, v.jogo, j.Chave); err != nil {
					return err
				}
			}
			// Sem vínculo, o perfil pode ser novo ou o jogo pode ter voltado à biblioteca: o tempo que já
			// está lá não é contado de novo.
			minimo, novo := j.Segundos, int64(0)
			if existe {
				minimo, novo = 0, max(0, j.Segundos-v.segundos)
			}
			if _, err := tx.Exec(`INSERT INTO tempos(jogo,pc,segundos) VALUES(?1,?2,?3+?4)
 ON CONFLICT(jogo,pc) DO UPDATE SET segundos=MAX(segundos+?4,?3)`, j.Chave, pc, minimo, novo); err != nil {
				return err
			}
			if _, err := tx.Exec("INSERT OR REPLACE INTO vinculos(biblioteca_id,jogo,segundos) VALUES(?,?,?)", j.ID, j.Chave, j.Segundos); err != nil {
				return err
			}
		}
		// Um jogo removido solta o vínculo, porque o SQLite reusa o id. O tempo dele continua no perfil.
		for id := range vinculos {
			if _, err := tx.Exec("DELETE FROM vinculos WHERE biblioteca_id=?", id); err != nil {
				return err
			}
		}
		return nil
	})
}

// mudarChave copia os dados quando o jogo passa a usar outra pasta na nuvem. Copia em vez de somar,
// para voltar ao nome antigo não contar o mesmo tempo duas vezes.
func mudarChave(tx *sql.Tx, pc, antiga, nova string) error {
	if _, err := tx.Exec(`INSERT INTO tempos(jogo,pc,segundos) SELECT ?,pc,segundos FROM tempos WHERE jogo=? AND pc=?
 ON CONFLICT(jogo,pc) DO UPDATE SET segundos=MAX(segundos,excluded.segundos)`, nova, antiga, pc); err != nil {
		return err
	}
	itens, err := lerItens(tx, "WHERE jogo=?", antiga)
	if err != nil {
		return err
	}
	for _, i := range itens {
		i.Jogo = nova
		if err := juntarItem(tx, i); err != nil {
			return err
		}
	}
	return nil
}

// Tempos soma o tempo de jogo de todos os PCs, por jogo.
func (p *Perfil) Tempos() (map[string]int64, error) {
	linhas, err := p.db.Query("SELECT jogo,SUM(segundos) FROM tempos GROUP BY jogo")
	if err != nil {
		return nil, err
	}
	defer linhas.Close()
	out := map[string]int64{}
	for linhas.Next() {
		var jogo string
		var segundos int64
		if err := linhas.Scan(&jogo, &segundos); err != nil {
			return nil, err
		}
		out[jogo] = segundos
	}
	return out, linhas.Err()
}

// Item é um dado do usuário sobre um jogo. Entre dois PCs, vale a alteração mais recente. Apagado marca
// a exclusão, para outro PC não trazer o item de volta.
type Item struct {
	Jogo       string `json:"jogo"`
	Tipo       string `json:"tipo"`
	Chave      string `json:"chave"`
	Valor      string `json:"valor"`
	Apagado    bool   `json:"apagado,omitempty"`
	AlteradoEm int64  `json:"alterado_em"`
	PC         string `json:"pc"`
}

func (i Item) maisNovoQue(o Item) bool {
	if i.AlteradoEm != o.AlteradoEm {
		return i.AlteradoEm > o.AlteradoEm
	}
	if i.PC != o.PC {
		return i.PC > o.PC
	}
	return i.Valor > o.Valor
}

const colunasItem = "jogo,tipo,chave,valor,apagado,alterado_em,pc"

type consulta interface {
	Query(string, ...any) (*sql.Rows, error)
}

func lerItens(db consulta, filtro string, args ...any) ([]Item, error) {
	linhas, err := db.Query("SELECT "+colunasItem+" FROM itens "+filtro+" ORDER BY jogo,tipo,chave", args...)
	if err != nil {
		return nil, err
	}
	defer linhas.Close()
	out := []Item{}
	for linhas.Next() {
		var i Item
		if err := linhas.Scan(&i.Jogo, &i.Tipo, &i.Chave, &i.Valor, &i.Apagado, &i.AlteradoEm, &i.PC); err != nil {
			return nil, err
		}
		out = append(out, i)
	}
	return out, linhas.Err()
}

func gravarItem(tx *sql.Tx, comando string, i Item) error {
	_, err := tx.Exec(comando+"("+colunasItem+") VALUES(?,?,?,?,?,?,?)", i.Jogo, i.Tipo, i.Chave, i.Valor, i.Apagado, i.AlteradoEm, i.PC)
	return err
}

func atual(tx *sql.Tx, i Item) (*Item, error) {
	itens, err := lerItens(tx, "WHERE jogo=? AND tipo=? AND chave=?", i.Jogo, i.Tipo, i.Chave)
	if err != nil || len(itens) == 0 {
		return nil, err
	}
	return &itens[0], nil
}

// Definir grava uma alteração feita neste PC. Ela sempre fica mais nova que a anterior, mesmo que o
// relógio do outro PC esteja adiantado.
func (p *Perfil) Definir(i Item) error {
	return p.transacao(func(tx *sql.Tx) error {
		antes, err := atual(tx, i)
		if err != nil {
			return err
		}
		if antes != nil {
			i.AlteradoEm = max(i.AlteradoEm, antes.AlteradoEm+1)
		}
		return gravarItem(tx, "INSERT OR REPLACE INTO itens", i)
	})
}

// Itens devolve os itens de um tipo, sem os apagados.
func (p *Perfil) Itens(jogo, tipo string) ([]Item, error) {
	return lerItens(p.db, "WHERE jogo=? AND tipo=? AND apagado=0", jogo, tipo)
}

// juntarItem fica com o mais recente e guarda o outro valor em itens_anteriores.
func juntarItem(tx *sql.Tx, i Item) error {
	antes, err := atual(tx, i)
	if err != nil {
		return err
	}
	if antes == nil {
		return gravarItem(tx, "INSERT INTO itens", i)
	}
	perde := i
	if i.maisNovoQue(*antes) {
		perde = *antes
		if err := gravarItem(tx, "INSERT OR REPLACE INTO itens", i); err != nil {
			return err
		}
	}
	if i.Valor == antes.Valor && i.Apagado == antes.Apagado {
		return nil
	}
	return gravarItem(tx, "INSERT OR IGNORE INTO itens_anteriores", perde)
}
