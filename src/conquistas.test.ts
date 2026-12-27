import { describe, expect, test } from "bun:test";
import type { Conquista, Game, ResumoConquistas } from "./api";
import { contarPorNivel, dataDoDesbloqueio, filtrarOrdenar, nivelRotulo, progressoDe, ultimasConquistas } from "./conquistas";

const a = (id: string, extra: Partial<Conquista> = {}): Conquista => ({
  id,
  name: id,
  description: "",
  icon: "",
  icon_gray: "",
  hidden: false,
  unlocked: false,
  unlock_time: null,
  percent: null,
  tier: null,
  ...extra,
});

const lista: Conquista[] = [
  a("A", { unlocked: true, unlock_time: 100, percent: 80, tier: "Common" }),
  a("B", { percent: 10, tier: "Rare" }),
  a("C", { unlocked: true, unlock_time: 300, percent: 1, tier: "UltraRare" }),
  a("D", { percent: 30, tier: "Uncommon" }),
  a("E"),
];

describe("conquistas", () => {
  test("conta apenas as desbloqueadas por nível", () => {
    expect(contarPorNivel(lista)).toEqual({ Common: 1, Uncommon: 0, Rare: 0, UltraRare: 1 });
  });

  test("filtra por estado", () => {
    expect(filtrarOrdenar(lista, "desbloqueadas", "todas", "nome").map((x) => x.id)).toEqual(["A", "C"]);
    expect(filtrarOrdenar(lista, "bloqueadas", "todas", "nome").map((x) => x.id)).toEqual(["B", "D", "E"]);
  });

  test("filtra por raridade e deixa sem raridade de fora", () => {
    expect(filtrarOrdenar(lista, "todas", "Rare", "nome").map((x) => x.id)).toEqual(["B"]);
  });

  test("ordena por mais recentes, raridade e nome", () => {
    expect(filtrarOrdenar(lista, "todas", "todas", "recentes").map((x) => x.id)).toEqual(["C", "A", "B", "D", "E"]);
    expect(filtrarOrdenar(lista, "todas", "todas", "raridade").map((x) => x.id)).toEqual(["C", "B", "D", "A", "E"]);
    expect(filtrarOrdenar(lista, "todas", "todas", "nome").map((x) => x.id)).toEqual(["A", "B", "C", "D", "E"]);
  });

  test("rótulos e datas em português", () => {
    expect(nivelRotulo("UltraRare")).toBe("Ultrarrara");
    expect(nivelRotulo(null)).toBe("Sem raridade");
    expect(dataDoDesbloqueio(null)).toBeNull();
    expect(dataDoDesbloqueio(0)).toBeNull();
    expect(dataDoDesbloqueio(1700000000)).toContain("2023");
  });
});

describe("progresso por jogo", () => {
  const jogo = (id: number, loja: "steam" | "epic" | null = "steam") => ({ id, name: `Jogo ${id}`, loja: loja && { nome: loja, id: "1", nuvem: "app" } }) as Game;
  const resumo = (id: number, unlocked: number, total: number, recentes: Conquista[] = [], progress_known = true) => ({ id, unlocked, total, progress_known, fetched_at: 1, recentes }) as ResumoConquistas;

  test("arredonda para baixo: só o jogo completo mostra 100%", () => {
    expect(progressoDe(jogo(1), resumo(1, 199, 200))).toEqual({ feitas: 199, total: 200, pct: 99 });
    expect(progressoDe(jogo(1), resumo(1, 200, 200))?.pct).toBe(100);
  });

  test("não mostra um zero que o app não sabe", () => {
    expect(progressoDe(jogo(1, "epic"), resumo(1, 0, 30))).toBeNull();
    expect(progressoDe(jogo(1, null), resumo(1, 0, 30))).toBeNull();
    expect(progressoDe(jogo(1), resumo(1, 0, 30, [], false))).toBeNull();
    expect(progressoDe(jogo(1), resumo(1, 0, 0))).toBeNull();
    expect(progressoDe(jogo(1))).toBeNull();
    expect(progressoDe(jogo(1), resumo(1, 0, 30))?.feitas).toBe(0);
    expect(progressoDe(jogo(1, null), resumo(1, 2, 30))?.feitas).toBe(2);
  });

  test("junta as últimas de todos os jogos, da mais nova para a mais antiga", () => {
    const c = (id: string, unlock_time: number) => a(id, { unlocked: true, unlock_time });
    const resumos = { 1: resumo(1, 2, 5, [c("a", 30), c("b", 10)]), 2: resumo(2, 1, 5, [c("c", 20)]), 3: resumo(3, 1, 5, [c("epic", 99)]) };
    const r = ultimasConquistas([jogo(1), jogo(2), jogo(3, "epic"), jogo(4)], resumos, 2);
    expect(r.map((x) => [x.jogo.id, x.conquista.id])).toEqual([[1, "a"], [2, "c"]]);
  });
});
