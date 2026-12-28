import { describe, expect, test } from "bun:test";
import type { Game } from "./api";
import { daPlataforma, plataformasCom } from "./Plataforma";
import { jogosDoInicio } from "./inicio";

const jogo = (id: number, loja: "steam" | "epic" | null, last_played_at: number | null = null) => ({ id, name: `Jogo ${id}`, last_played_at, loja: loja && { nome: loja, id: "1", nuvem: "app" } }) as Game;

describe("plataformas", () => {
  test("oferece só as que têm jogos, e nenhuma quando há uma só", () => {
    expect(plataformasCom([jogo(1, "epic"), jogo(2, null)])).toEqual(["todas", "epic", "pasta"]);
    expect(plataformasCom([jogo(1, "steam"), jogo(2, "steam")])).toEqual([]);
    expect(plataformasCom([])).toEqual([]);
  });

  test("filtra pela origem", () => {
    const jogos = [jogo(1, "steam"), jogo(2, "epic"), jogo(3, null)];
    expect(daPlataforma(jogos, "pasta").map((j) => j.id)).toEqual([3]);
    expect(daPlataforma(jogos, "todas")).toHaveLength(3);
  });
});

test("início mostra os últimos jogados e mantém um destaque antigo na lista", () => {
  const jogos = Array.from({ length: 15 }, (_, i) => jogo(i + 1, null, i + 1));
  expect(jogosDoInicio(jogos, null, "recentes", { instalacoes: {}, resumos: {} }).map((j) => j.id)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  expect(jogosDoInicio(jogos, jogos[0], "recentes", { instalacoes: {}, resumos: {} }).at(-1)?.id).toBe(1);
});
