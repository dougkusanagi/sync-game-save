package library

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

const (
	// CloudStore: a loja sincroniza o save; o app só guarda versões.
	CloudStore = "loja"
	// CloudApp: o app sincroniza o save, como nos jogos sem loja.
	CloudApp = "app"
)

// Store liga o jogo a uma loja. Fica em settings, e não numa coluna nova: assim, versões anteriores
// do app continuam abrindo a mesma biblioteca.
type Store struct {
	Name   string `json:"nome"`
	ID     string `json:"id"`
	Launch string `json:"lancamento,omitempty"`
	Cloud  string `json:"nuvem"`
}

func storeKey(id int64) string { return fmt.Sprintf("store:%d", id) }

// executor é o que o banco e uma transação têm em comum.
type executor interface {
	Exec(query string, args ...any) (sql.Result, error)
}

func setStore(db executor, id int64, s Store) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	_, err = db.Exec("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", storeKey(id), string(raw))
	return err
}

// SetStore liga um jogo existente a uma loja.
func (l *Library) SetStore(id int64, s Store) error {
	var n int
	if err := l.db.QueryRow("SELECT 1 FROM games WHERE id=?", id).Scan(&n); errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	} else if err != nil {
		return err
	}
	return setStore(l.db, id, s)
}

func (l *Library) store(id int64) (*Store, error) {
	raw, err := l.Setting(storeKey(id))
	if err != nil || raw == nil {
		return nil, err
	}
	return lerStore(id, *raw)
}

func lerStore(id int64, raw string) (*Store, error) {
	var s Store
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		return nil, fmt.Errorf("os dados da loja do jogo %d não puderam ser lidos: %w", id, err)
	}
	return &s, nil
}
