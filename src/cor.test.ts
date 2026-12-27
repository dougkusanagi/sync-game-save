import { expect, test } from "bun:test";
import { corDoFundo, tomDoLogo, veusDaArte } from "./cor";

test("a cor do fundo segue a cor da arte e ignora os cinzas", () => {
  const vermelho = [200, 20, 20, 255];
  const cinza = [128, 128, 128, 255];
  expect(corDoFundo([...vermelho, ...cinza, ...cinza])).toMatch(/^hsl\(0 \d+% 26%\)$/);
  expect(corDoFundo(cinza)).toBe("hsl(0 0% 26%)");
  expect(corDoFundo([0, 0, 255, 255])).toBe("hsl(240 62% 26%)");
  expect(corDoFundo([])).toBe("hsl(250 30% 26%)");
});

test("tons opostos não viram marrom: vence o matiz mais presente", () => {
  const azul = [30, 90, 220, 255];
  const laranja = [230, 120, 30, 255];
  expect(corDoFundo([...azul, ...azul, ...laranja])).toMatch(/^hsl\(2[12]\d /);
});

test("o véu é forte só na parte da arte que atrapalha o texto de cada tema", () => {
  const largura = 50;
  // Metade esquerda branca, metade direita preta.
  const arte = Array.from({ length: largura * 20 }, (_, i) => (i % largura < largura / 2 ? [255, 255, 255, 255] : [0, 0, 0, 255])).flat();
  const v = veusDaArte(arte, largura);
  const n = (nome: string) => parseInt(v[nome]);
  expect(n("--veu-lado-e")).toBeGreaterThan(70);
  expect(n("--veu-esq-e")).toBeGreaterThan(70);
  expect(n("--veu-dir-e")).toBe(12);
  expect(n("--veu-lado-c")).toBe(12);
  expect(n("--veu-dir-c")).toBeGreaterThan(70);
});

test("o tom do logo ignora os pontos transparentes", () => {
  const vazio = [255, 255, 255, 0];
  expect(tomDoLogo([...vazio, ...vazio, 0, 0, 0, 255])).toBe("escuro");
  expect(tomDoLogo([0, 0, 0, 0, 250, 250, 250, 255])).toBe("claro");
  expect(tomDoLogo([120, 130, 125, 255])).toBeNull();
  expect(tomDoLogo(vazio)).toBeNull();
});
