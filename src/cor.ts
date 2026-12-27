/** Cor que resume uma imagem, já escurecida, para servir de fundo. Vence o matiz mais presente: a média de tons opostos daria marrom. */
export function corDoFundo(rgba: ArrayLike<number>): string {
  if (rgba.length === 0) return "hsl(250 30% 26%)";
  const faixas = Array.from({ length: 12 }, () => ({ x: 0, y: 0, s: 0, peso: 0 }));
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b] = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 0.04) continue;
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    const f = faixas[Math.floor(h / 30) % 12];
    f.x += Math.cos((h * Math.PI) / 180) * d;
    f.y += Math.sin((h * Math.PI) / 180) * d;
    f.s += (d / (1 - Math.abs(max + min - 1))) * d;
    f.peso += d;
  }
  // Um matiz pode cair na divisa de duas faixas: cada uma conta com as vizinhas.
  const somas = faixas.map((f, i) => {
    const [a, c] = [faixas[(i + 11) % 12], faixas[(i + 1) % 12]];
    return { x: a.x + f.x + c.x, y: a.y + f.y + c.y, s: a.s + f.s + c.s, peso: a.peso + f.peso + c.peso };
  });
  const { x, y, s, peso } = somas.reduce((a, b) => (b.peso > a.peso ? b : a));
  if (peso === 0) return "hsl(0 0% 26%)";
  const h = (Math.round((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
  return `hsl(${h} ${Math.round(Math.min(0.62, s / peso) * 100)}% 26%)`;
}

const brilho = (rgba: ArrayLike<number>, i: number) => (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;

/** Partes da arte atrás dos textos, em frações da imagem (x0, x1, y0, y1): a coluna do jogo, os cantos do topo e, na tela estreita, o meio do topo. */
const REGIOES = { lado: [0, 0.32, 0.35, 0.95], esq: [0, 0.24, 0, 0.16], dir: [0.54, 0.8, 0, 0.16], meio: [0.37, 0.64, 0, 0.16] } as const;

/** Força do véu, em %, para reduzir um ponto até o que o texto tolera atrás dele. O véu cheio ainda deixa passar 15%. */
const forca = (v: number, tolera: number) => `${Math.round(Math.min(0.92, Math.max(0.12, (1 - tolera / Math.max(v, 0.01)) / 0.85)) * 100)}%`;

/**
 * Quanto cobrir cada parte da arte para o texto continuar legível: `-e` no tema escuro e `-c` no claro.
 * Só os pontos que atrapalham contam: uma arte escura no tema escuro fica quase intacta.
 */
export function veusDaArte(rgba: ArrayLike<number>, largura: number): Record<string, string> {
  const altura = rgba.length / 4 / largura;
  const veus: Record<string, string> = {};
  for (const [nome, [x0, x1, y0, y1]] of Object.entries(REGIOES)) {
    const tons: number[] = [];
    for (let y = Math.floor(y0 * altura); y < y1 * altura; y++)
      for (let x = Math.floor(x0 * largura); x < x1 * largura; x++) tons.push(brilho(rgba, (y * largura + x) * 4));
    tons.sort((a, b) => a - b);
    const corte = Math.floor(tons.length * 0.02);
    veus[`--veu-${nome}-e`] = forca(tons[tons.length - 1 - corte], 0.32);
    veus[`--veu-${nome}-c`] = forca(1 - tons[corte], 0.28);
  }
  return veus;
}

/** Diz se o logo é escuro ou claro no conjunto: ele some num fundo do mesmo tom. */
export function tomDoLogo(rgba: ArrayLike<number>): "escuro" | "claro" | null {
  let total = 0;
  let soma = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    total += rgba[i + 3];
    soma += brilho(rgba, i) * rgba[i + 3];
  }
  if (total === 0) return null;
  return soma / total < 0.3 ? "escuro" : soma / total > 0.62 ? "claro" : null;
}
