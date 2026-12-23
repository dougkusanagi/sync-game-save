import { describe, expect, test } from "bun:test";
import { atenuacao, EFEITOS, ESCALA, PADRAO, lerConfig, limitar } from "./som";

const RAROS = ["jogar", "sincronizado", "sucesso", "aviso", "erro"];

describe("efeitos sonoros", () => {
  for (const [nome, e] of Object.entries(EFEITOS)) {
    test(`${nome}: curto, suave, na escala e sem agudos estridentes`, () => {
      const maximo = RAROS.includes(nome) ? 1.3 : 0.4;
      expect(e.ataque).toBeGreaterThanOrEqual(0.004);
      expect(e.vol).toBeLessThanOrEqual(0.5);
      for (const freq of e.halo ?? []) expect(Object.values(ESCALA)).toContain(freq);
      // Só os raros pedem atenção: a música não pode oscilar a cada clique.
      if (e.destaque) expect(RAROS).toContain(nome);
      for (const notas of e.variantes) {
        expect(e.dur + Math.max(...notas.map((n) => n.atraso))).toBeLessThanOrEqual(maximo);
        for (const n of notas) {
          expect(Object.values(ESCALA)).toContain(n.freq);
          expect(n.freq).toBeLessThanOrEqual(1000);
        }
      }
    });
  }

  test("mover o foco é o som mais discreto e tem variações", () => {
    for (const [nome, e] of Object.entries(EFEITOS)) if (nome !== "foco") expect(e.vol).toBeGreaterThan(EFEITOS.foco.vol);
    expect(EFEITOS.foco.variantes.length).toBeGreaterThanOrEqual(3);
    expect(EFEITOS.confirmar.variantes.length).toBeGreaterThanOrEqual(3);
  });

  test("a repetição baixa o volume até um piso", () => {
    expect(atenuacao(0)).toBe(1);
    expect(atenuacao(3)).toBeLessThan(1);
    expect(atenuacao(100)).toBe(0.45);
  });
});

describe("configuração", () => {
  test("padrão tem volume baixo", () => {
    expect(PADRAO.volEfeitos).toBeLessThanOrEqual(0.4);
    expect(PADRAO.volFundo).toBeLessThanOrEqual(0.2);
  });

  test("limita volume entre 0 e 1 e ignora lixo", () => {
    expect(limitar(5)).toBe(1);
    expect(limitar(-2)).toBe(0);
    expect(limitar(Number.NaN)).toBe(0);
    expect(limitar("alto")).toBe(0);
  });

  test("lê o que foi guardado e cai no padrão com dados inválidos", () => {
    expect(lerConfig(null)).toEqual(PADRAO);
    expect(lerConfig("isso não é json")).toEqual(PADRAO);
    expect(lerConfig(JSON.stringify({ efeitos: false, volFundo: 9, volEfeitos: "x" }))).toEqual({
      efeitos: false,
      volEfeitos: 0,
      fundo: PADRAO.fundo,
      volFundo: 1,
    });
  });
});
