package perfil

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

type pcTeste struct {
	*Perfil
	pc PC
	t  *testing.T
}

func novoPC(t *testing.T, id string) pcTeste {
	t.Helper()
	p, err := Abrir(filepath.Join(t.TempDir(), "perfil.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { p.Fechar() })
	return pcTeste{p, PC{ID: id, Nome: "PC-" + strings.ToUpper(id)}, t}
}

func (p pcTeste) jogou(jogos ...Jogo) {
	p.t.Helper()
	if err := p.Conciliar(p.pc.ID, jogos); err != nil {
		p.t.Fatal(err)
	}
}

func (p pcTeste) sincronizar(pasta string) Situacao {
	p.t.Helper()
	s, err := p.Sincronizar(pasta, p.pc)
	if err != nil {
		p.t.Fatal(err)
	}
	return s
}

func (p pcTeste) tempo(jogo string, esperado int64) {
	p.t.Helper()
	tempos, err := p.Tempos()
	if err != nil || tempos[jogo] != esperado {
		p.t.Fatalf("%s: tempo de %s = %d, esperado %d (%v)", p.pc.ID, jogo, tempos[jogo], esperado, err)
	}
}

func (p pcTeste) nota(valor string, quando int64) {
	p.t.Helper()
	if err := p.Definir(Item{Jogo: "hades", Tipo: "nota", Chave: "geral", Valor: valor, AlteradoEm: quando, PC: p.pc.ID}); err != nil {
		p.t.Fatal(err)
	}
}

func (p pcTeste) temNota(esperado string) {
	p.t.Helper()
	itens, err := p.Itens("hades", "nota")
	if err != nil || len(itens) != 1 || itens[0].Valor != esperado {
		p.t.Fatal(p.pc.ID, itens, err)
	}
}

func TestDoisPCsSomamOTempoSemContarDuasVezes(t *testing.T) {
	pasta := t.TempDir()
	a, b := novoPC(t, "a"), novoPC(t, "b")
	a.jogou(Jogo{1, "hades", 100})
	b.jogou(Jogo{9, "hades", 40})
	a.sincronizar(pasta)
	if s := b.sincronizar(pasta); !s.Mudou || !reflect.DeepEqual(s.PCs, []string{"PC-B", "PC-A"}) {
		t.Fatal(s)
	}
	// Os dois jogam sem se ver.
	a.jogou(Jogo{1, "hades", 150})
	b.jogou(Jogo{9, "hades", 60})
	for range 3 {
		a.sincronizar(pasta)
		b.sincronizar(pasta)
	}
	a.tempo("hades", 210)
	b.tempo("hades", 210)
	// Sem novidades, nada muda nem é regravado: cada gravação faria o serviço de nuvem trabalhar.
	antes, _ := os.Stat(filepath.Join(pasta, "a.json"))
	if s := a.sincronizar(pasta); s.Mudou {
		t.Fatal(s)
	}
	if depois, _ := os.Stat(filepath.Join(pasta, "a.json")); !os.SameFile(antes, depois) || !depois.ModTime().Equal(antes.ModTime()) {
		t.Fatal("arquivo regravado sem mudança")
	}
}

func TestMesmoItemAlteradoNosDoisPCsFicaComOMaisRecenteEGuardaOOutro(t *testing.T) {
	pasta := t.TempDir()
	a, b := novoPC(t, "a"), novoPC(t, "b")
	a.nota("do A", 100)
	b.nota("do B", 200)
	a.sincronizar(pasta)
	b.sincronizar(pasta)
	a.sincronizar(pasta)
	a.temNota("do B")
	b.temNota("do B")
	for _, p := range []pcTeste{a, b} {
		var valor string
		if err := p.db.QueryRow("SELECT valor FROM itens_anteriores").Scan(&valor); err != nil || valor != "do A" {
			t.Fatal(p.pc.ID, valor, err)
		}
	}
	// O relógio de A está atrasado: a alteração feita depois de ver a de B vale mesmo assim.
	a.nota("de novo A", 150)
	a.sincronizar(pasta)
	b.sincronizar(pasta)
	b.temNota("de novo A")
}

func TestMesmoInstanteDaOMesmoResultadoEmQualquerOrdem(t *testing.T) {
	x := Dados{Itens: []Item{{Jogo: "hades", Tipo: "nota", Chave: "geral", Valor: "x", AlteradoEm: 5, PC: "a"}}}
	y := Dados{Itens: []Item{{Jogo: "hades", Tipo: "nota", Chave: "geral", Valor: "y", AlteradoEm: 5, PC: "b"}}}
	a, b := novoPC(t, "a"), novoPC(t, "b")
	for _, d := range []Dados{x, y, x} {
		if err := a.juntar(d); err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []Dados{y, x} {
		if err := b.juntar(d); err != nil {
			t.Fatal(err)
		}
	}
	a.temNota("y")
	b.temNota("y")
}

func TestItemApagadoNaoVoltaPeloOutroPC(t *testing.T) {
	pasta := t.TempDir()
	a, b := novoPC(t, "a"), novoPC(t, "b")
	a.nota("x", 1)
	a.sincronizar(pasta)
	b.sincronizar(pasta)
	if err := b.Definir(Item{Jogo: "hades", Tipo: "nota", Chave: "geral", Apagado: true, AlteradoEm: 2, PC: "b"}); err != nil {
		t.Fatal(err)
	}
	b.sincronizar(pasta)
	a.sincronizar(pasta)
	b.sincronizar(pasta)
	for _, p := range []pcTeste{a, b} {
		if itens, err := p.Itens("hades", "nota"); err != nil || len(itens) != 0 {
			t.Fatal(p.pc.ID, itens, err)
		}
	}
}

func TestPerfilPerdidoVoltaPelaPastaSemDobrarOTempo(t *testing.T) {
	pasta := t.TempDir()
	a := novoPC(t, "a")
	a.jogou(Jogo{1, "hades", 100})
	a.nota("x", 1)
	a.sincronizar(pasta)
	// Mesmo PC e mesma biblioteca, com o perfil apagado.
	novo := novoPC(t, "a")
	novo.jogou(Jogo{1, "hades", 100})
	novo.sincronizar(pasta)
	novo.tempo("hades", 100)
	novo.temNota("x")
	// Windows reinstalado: outro ID e biblioteca vazia.
	formatado := novoPC(t, "z")
	formatado.sincronizar(pasta)
	formatado.jogou(Jogo{1, "hades", 5})
	formatado.tempo("hades", 105)
}

func TestConciliarNaoMisturaJogosQueReusamOID(t *testing.T) {
	a := novoPC(t, "a")
	a.jogou(Jogo{1, "hades", 100})
	a.jogou() // removido
	a.jogou(Jogo{1, "celeste", 0})
	a.tempo("celeste", 0)
	a.jogou(Jogo{1, "celeste", 30})
	a.tempo("celeste", 30)
	// Uma versão antiga do app trocou o jogo sem avisar o perfil.
	a.jogou(Jogo{1, "grime", 10})
	a.tempo("grime", 10)
	// O jogo volta à biblioteca zerado e continua de onde parou.
	a.jogou(Jogo{1, "grime", 10}, Jogo{2, "hades", 0})
	a.tempo("hades", 100)
	a.jogou(Jogo{1, "grime", 10}, Jogo{2, "hades", 7})
	a.tempo("hades", 107)
}

func TestMudarDePastaLevaOsDadosEVoltarNaoDobra(t *testing.T) {
	a := novoPC(t, "a")
	a.nota("x", 1)
	a.jogou(Jogo{1, "hades", 100})
	a.jogou(Jogo{1, "hades 2", 110})
	a.tempo("hades 2", 110)
	if itens, err := a.Itens("hades 2", "nota"); err != nil || len(itens) != 1 {
		t.Fatal(itens, err)
	}
	a.jogou(Jogo{1, "hades", 110})
	a.tempo("hades", 110)
}

func TestArquivosDaPastaComProblemaNaoAfetamOsOutros(t *testing.T) {
	pasta := t.TempDir()
	a, b := novoPC(t, "a"), novoPC(t, "b")
	a.jogou(Jogo{1, "hades", 100})
	a.sincronizar(pasta)
	gravar := func(nome, texto string) {
		if err := os.WriteFile(filepath.Join(pasta, nome), []byte(texto), 0644); err != nil {
			t.Fatal(err)
		}
	}
	gravar("metade.json", `{"formato":1,"pc":{"id":"c"`)
	gravar("negativo.json", `{"formato":1,"pc":{"id":"d","nome":"D"},"tempos":[{"jogo":"hades","pc":"d","segundos":-5}],"itens":[]}`)
	gravar("futuro.json", `{"formato":2,"pc":"outro jeito"}`)
	// Cópia de conflito criada pelo OneDrive: mesmo PC, dados mais novos.
	gravar("a-PC-SALA.json", `{"formato":1,"pc":{"id":"a","nome":"PC-A"},"tempos":[{"jogo":"hades","pc":"a","segundos":120}],"itens":[]}`)
	s := b.sincronizar(pasta)
	if !reflect.DeepEqual(s.Ilegiveis, []string{"metade.json", "negativo.json"}) || !reflect.DeepEqual(s.Novos, []string{"futuro.json"}) || len(s.PCs) != 2 {
		t.Fatal(s)
	}
	b.tempo("hades", 120)
	// O próprio arquivo estragado é refeito; o de uma versão mais nova fica como está.
	gravar("b.json", "{")
	b.sincronizar(pasta)
	if x, err := lerArquivo(filepath.Join(pasta, "b.json")); err != nil || x.PC.ID != "b" {
		t.Fatal(x, err)
	}
	gravar("b.json", `{"formato":2}`)
	b.sincronizar(pasta)
	if bruto, _ := os.ReadFile(filepath.Join(pasta, "b.json")); string(bruto) != `{"formato":2}` {
		t.Fatal(string(bruto))
	}
}

func TestBancoDanificadoEGuardadoERefeito(t *testing.T) {
	dir := t.TempDir()
	caminho := filepath.Join(dir, "perfil.db")
	if err := os.WriteFile(caminho, []byte(strings.Repeat("isto não é um banco", 100)), 0644); err != nil {
		t.Fatal(err)
	}
	p, err := Abrir(caminho)
	if err != nil {
		t.Fatal(err)
	}
	defer p.Fechar()
	if copias, _ := filepath.Glob(caminho + ".danificado-*"); len(copias) != 1 {
		t.Fatal(copias)
	}
	if _, err := p.Tempos(); err != nil {
		t.Fatal(err)
	}
}

func TestBancoDeVersaoMaisNovaNaoEAlterado(t *testing.T) {
	a := novoPC(t, "a")
	if _, err := a.db.Exec("PRAGMA user_version=99"); err != nil {
		t.Fatal(err)
	}
	if err := a.migrar(); err == nil {
		t.Fatal("aceitou um esquema desconhecido")
	}
}
