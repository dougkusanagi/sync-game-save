import { expect, test } from "bun:test";
import { corDoFundo } from "./cor";

test("a cor do fundo segue a cor da arte e ignora os cinzas", () => {
  const vermelho = [200, 20, 20, 255];
  const cinza = [128, 128, 128, 255];
  expect(corDoFundo([...vermelho, ...cinza, ...cinza])).toMatch(/^hsl\(0 \d+% 26%\)$/);
  expect(corDoFundo(cinza)).toBe("hsl(0 0% 26%)");
  expect(corDoFundo([0, 0, 255, 255])).toBe("hsl(240 62% 26%)");
  expect(corDoFundo([])).toBe("hsl(250 30% 26%)");
});
