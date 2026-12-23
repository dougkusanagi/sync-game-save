import { describe, expect, test } from "bun:test";
import { compor, MOVIMENTOS, PROGRESSOES, TEMPOS_POR_ACORDE, type Trecho } from "./musica";

/** Sorteio com semente (mulberry32): o teste ouve sempre a mesma música. */
function semear(s: number): () => number {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trechos(semente: number, total: number): Trecho[] {
  const partitura = compor(semear(semente));
  return Array.from({ length: total }, () => partitura.next().value);
}

const DO_MAIOR = [0, 2, 4, 5, 7, 9, 11];
const afinadas = (t: Trecho) => t.notas.filter((n) => n.voz !== "pulso" && n.voz !== "chiado");
const doTipo = (t: Trecho, voz: string) => t.notas.filter((n) => n.voz === voz);
/** O que se ouve num trecho, sem os detalhes de volume e posição. */
const desenho = (t: Trecho) => t.notas.map((n) => `${n.voz}${n.midi}@${n.t}`).join(" ");

describe("música ambiente", () => {
  const musica = [1, 2, 3].flatMap((s) => trechos(s, 200));

  test("combina com os efeitos: só notas de dó maior, sem agudos estridentes", () => {
    for (const t of musica) {
      for (const n of afinadas(t)) {
        expect(DO_MAIOR).toContain(n.midi % 12);
        expect(n.midi).toBeGreaterThanOrEqual(36);
        expect(n.midi).toBeLessThanOrEqual(84);
      }
    }
  });

  test("cada nota começa dentro do seu trecho, com volume e posição válidos", () => {
    for (const n of musica.flatMap((t) => t.notas)) {
      expect(n.t).toBeGreaterThanOrEqual(0);
      expect(n.t).toBeLessThan(TEMPOS_POR_ACORDE);
      expect(n.vol).toBeGreaterThan(0);
      expect(n.vol).toBeLessThanOrEqual(1);
      expect(Math.abs(n.pan)).toBeLessThanOrEqual(1);
    }
  });

  test("os acordes não têm notas coladas, que soariam ásperas", () => {
    for (const { notas } of PROGRESSOES.flat()) for (let i = 1; i < notas.length; i++) expect(notas[i] - notas[i - 1]).toBeGreaterThanOrEqual(2);
  });

  test("não fica monótona: sempre há movimento além do acorde e nenhum trecho repete o anterior", () => {
    for (const [i, t] of musica.entries()) {
      expect(doTipo(t, "arpejo").length + doTipo(t, "melodia").length + doTipo(t, "sino").length).toBeGreaterThan(0);
      if (i > 0) expect(desenho(t)).not.toBe(desenho(musica[i - 1]));
    }
  });

  test("começa calma, e só o auge tem pulso", () => {
    const inicio = trechos(9, 1)[0];
    expect(inicio.movimento).toBe("aurora");
    expect(doTipo(inicio, "arpejo")).toHaveLength(0);
    for (const t of musica) expect(doTipo(t, "pulso").length > 0).toBe(t.movimento === "auge");
    expect(new Set(musica.map((t) => t.movimento)).size).toBe(Object.keys(MOVIMENTOS).length);
  });

  test("a peça seguinte usa outros acordes", () => {
    const lista = trechos(4, 200);
    // A abertura de cada peça mostra a progressão principal dela.
    const abertura = (p: number) => lista.filter((t) => t.peca === p).slice(0, 4).map((t) => doTipo(t, "acorde").map((n) => n.midi).join()).join("|");
    for (let p = 1; p < lista[lista.length - 1].peca; p++) expect(abertura(p)).not.toBe(abertura(p - 1));
  });
});
