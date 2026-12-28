import { describe, expect, test } from "bun:test";
import { jogosDoInicio } from "./inicio";
import type { Game, ResumoConquistas } from "./api";
import { dadoDaOrdem, ordenarJogos, ORDENS, tempoDeJogo, ultimaPartida, type OrdemLib } from "./ordem";

const jogo = (id: number, name: string, extra: Partial<Game> = {}) => ({ id, name, last_played_at: null, playtime_secs: 0, loja: { nome: "steam", id: String(id), nuvem: "loja" }, ...extra }) as Game;
const a = jogo(1, "Álamo", { last_played_at: 100, playtime_secs: 50 });
const b = jogo(2, "Bravo", { jogado_na_loja: 900, last_played_at: 200, tempo_na_loja: 7200, playtime_secs: 60 });
const c = jogo(3, "Costa");
const resumo = (id: number, unlocked: number) => ({ id, unlocked, total: 10, progress_known: true, fetched_at: 0, recentes: [], proxima: null }) as ResumoConquistas;
const dados = { instalacoes: { 1: { id: 1, bytes: 5e9, instalado_em: 10 }, 3: { id: 3, bytes: 1e6, instalado_em: 99 } }, resumos: { 1: resumo(1, 0), 3: resumo(3, 7) } };

describe("ordem da biblioteca", () => {
  test("cada opção ordena do maior para o menor, e quem não tem o dado fica no fim", () => {
    const ids = (o: OrdemLib) => ordenarJogos([c, b, a], o, dados).map((j) => j.id);
    expect(ids("recentes")).toEqual([2, 1, 3]);
    expect(ids("tempo")).toEqual([2, 1, 3]);
    expect(ids("instalados")).toEqual([3, 1, 2]);
    expect(ids("tamanho")).toEqual([1, 3, 2]);
    expect(ids("conquistas")).toEqual([3, 1, 2]);
    expect(ids("nome")).toEqual([1, 2, 3]);
    expect(ORDENS.length).toBe(6);
  });
  test("partidas abertas direto pela loja contam, sem somar o mesmo tempo duas vezes", () => {
    expect(ultimaPartida(b)).toBe(900);
    expect(tempoDeJogo(b)).toBe(7200);
    expect(ultimaPartida(c)).toBeNull();
  });
  test("o cartão mostra o dado da ordem", () => {
    expect(dadoDaOrdem(a, "tamanho", dados)).toBe("4,7 GB");
    expect(dadoDaOrdem(b, "tamanho", dados)).toBeNull();
    expect(dadoDaOrdem(b, "tempo", dados)).toBe("2 h");
    expect(dadoDaOrdem(c, "recentes", dados)).toBe("Nunca jogado");
  });
  test("a faixa do Início segue a ordem, com 12 jogos e o destaque sempre presente", () => {
    const ids = (o: OrdemLib) => jogosDoInicio([c, b, a], null, o, dados).map((j) => j.id);
    expect(ids("recentes")).toEqual([2, 1, 3]);
    expect(ids("tamanho")).toEqual([1, 3, 2]);
    const muitos = Array.from({ length: 20 }, (_, i) => jogo(i + 1, String.fromCharCode(65 + i)));
    const faixa = jogosDoInicio(muitos, muitos[19], "nome", dados).map((j) => j.name);
    expect(faixa.length).toBe(12);
    expect(faixa[0]).toBe("A");
    expect(faixa[11]).toBe("T");
  });
});
