import { expect, test } from "bun:test";
import type { VersaoSave } from "./api";
import { quandoLegivel } from "./format";
import { pontosDaLinha } from "./versoes";

const v = (id: number, guardada = false): VersaoSave => ({ id: `${id}_PC`, arquivos: 1, bytes: 1, nome: "", guardada, tempo_secs: null, igual_local: false });
const ids = (l: VersaoSave[]) => l.map((x) => Number.parseInt(x.id));

test("a linha do tempo inclui versões guardadas antigas, sem mudar a ordem", () => {
  expect(ids(pontosDaLinha([v(9), v(8), v(7), v(6), v(5), v(4), v(3, true)]))).toEqual([9, 8, 7, 6, 3]);
  expect(ids(pontosDaLinha([v(9, true), v(8)]))).toEqual([9, 8]);
  expect(pontosDaLinha([])).toEqual([]);
  // No máximo duas guardadas: as recentes também precisam aparecer.
  expect(ids(pontosDaLinha([v(9), v(8), v(7), v(3, true), v(2, true), v(1, true)]))).toEqual([9, 8, 7, 3, 2]);
});

test("datas próximas aparecem como hoje e ontem", () => {
  const agora = new Date(2026, 11, 26, 20, 0);
  const seg = (d: Date) => d.getTime() / 1000;
  expect(quandoLegivel(seg(new Date(2026, 11, 26, 9, 5)), agora)).toBe("Hoje, 09:05");
  expect(quandoLegivel(seg(new Date(2026, 11, 25, 22, 14)), agora)).toBe("Ontem, 22:14");
  expect(quandoLegivel(seg(new Date(2026, 11, 12, 10, 0)), agora)).toBe("12 de dezembro, 10:00");
  expect(quandoLegivel(seg(new Date(2025, 5, 3, 10, 0)), agora)).toBe("3 de junho de 2025");
  expect(quandoLegivel(null, agora)).toBe("Data desconhecida");
});
