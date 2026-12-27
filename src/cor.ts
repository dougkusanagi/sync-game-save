/** Cor que resume uma imagem, já escurecida, para servir de fundo. Pontos coloridos pesam mais que os cinzas. */
export function corDoFundo(rgba: ArrayLike<number>): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    const peso = 0.05 + (max - min) / 255;
    r += rgba[i] * peso;
    g += rgba[i + 1] * peso;
    b += rgba[i + 2] * peso;
    total += peso;
  }
  if (total === 0) return "hsl(250 30% 26%)";
  [r, g, b] = [r / total / 255, g / total / 255, b / total / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return `hsl(${Math.round(h * 60)} ${Math.round(Math.min(0.62, s) * 100)}% 26%)`;
}
