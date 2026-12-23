// Som da interface, sintetizado com WebAudio (criado do zero; nenhum sample de terceiros).
// - Efeitos: os mesmos instrumentos da música (piano elétrico, cristal, acorde aveludado), na mesma escala e
//   numa sala parecida. Os frequentes são curtos e baixos; só os raros (abrir o jogo, save enviado) têm mais
//   presença, e nesses a música abaixa por um instante.
// - Contra o cansaço: variações, posição na tela e volume menor quando o som se repete.
// - Fundo: música composta na hora, em src/musica.ts.
// - Volume baixo por padrão, controles separados, e silêncio com o jogo aberto ou a janela escondida.

import { filtrar, Musica, ruido, salao, TAXA } from "./musica";

export type ConfigSom = { efeitos: boolean; volEfeitos: number; fundo: boolean; volFundo: number };

export const PADRAO: ConfigSom = { efeitos: true, volEfeitos: 0.3, fundo: true, volFundo: 0.12 };

export function limitar(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
  return Math.min(1, Math.max(0, n));
}

/** Lê a configuração guardada. Qualquer dado estranho cai nos valores padrão. */
export function lerConfig(bruto: string | null): ConfigSom {
  if (!bruto) return { ...PADRAO };
  try {
    const o = JSON.parse(bruto) as Partial<ConfigSom>;
    return {
      efeitos: typeof o.efeitos === "boolean" ? o.efeitos : PADRAO.efeitos,
      volEfeitos: o.volEfeitos === undefined ? PADRAO.volEfeitos : limitar(o.volEfeitos),
      fundo: typeof o.fundo === "boolean" ? o.fundo : PADRAO.fundo,
      volFundo: o.volFundo === undefined ? PADRAO.volFundo : limitar(o.volFundo),
    };
  } catch {
    return { ...PADRAO };
  }
}

export type NomeEfeito =
  | "foco"
  | "limite"
  | "confirmar"
  | "voltar"
  | "painel"
  | "aba"
  | "ligar"
  | "desligar"
  | "jogar"
  | "sincronizado"
  | "sucesso"
  | "aviso"
  | "erro"
  | "remover";

/** Lá menor pentatônico, a mesma escala do fundo: qualquer combinação de sons combina entre si. */
export const ESCALA = { mi3: 164.81, sol3: 196, la3: 220, do4: 261.63, re4: 293.66, mi4: 329.63, sol4: 392, la4: 440, do5: 523.25, re5: 587.33, mi5: 659.25, sol5: 783.99, la5: 880 };
const N = ESCALA;

type Timbre = {
  onda?: OscillatorType;
  /** Soma de parciais: múltiplo da nota, volume e duração relativos. Pares quase iguais dão corpo ao som. */
  parciais: readonly (readonly [number, number, number])[];
  /** Modulação que dá o brilho do ataque e logo some, como no piano elétrico: razão, começo e fim. */
  fm?: readonly [number, number, number];
  /** A nota começa mais aguda e cai em milésimos de segundo: a batida de um dedo numa superfície. */
  batida?: number;
};
const TIMBRES = {
  toque: { parciais: [[1, 1, 1], [2, 0.14, 0.4]], batida: 1.7 },
  tecla: { parciais: [[1, 1, 1], [1.004, 0.4, 0.9]], fm: [2, 1.1, 0.06] },
  cristal: { parciais: [[1, 0.8, 1], [1.005, 0.4, 0.9], [2, 0.22, 0.6], [3.01, 0.07, 0.35]] },
  veludo: { onda: "triangle", parciais: [[0.997, 0.6, 1], [1.004, 0.5, 1], [2, 0.12, 0.5]] },
} satisfies Record<string, Timbre>;

type Nota = { freq: number; atraso: number };
export type Efeito = {
  /** Sequências equivalentes; o app alterna entre elas para o som não ficar repetitivo. */
  variantes: Nota[][];
  timbre: keyof typeof TIMBRES;
  dur: number;
  ataque: number;
  vol: number;
  /** Quanto vai para a reverberação (0 a 1). */
  eco: number;
  /** Sopro suave por baixo das notas: sobe ou desce. */
  sopro?: "sobe" | "desce";
  /** Batida grave por baixo, que dá peso ao gesto. */
  corpo?: number;
  /** Acorde suave que cresce por trás das notas. */
  halo?: number[];
  /** A música abaixa por um instante para o som aparecer. */
  destaque?: boolean;
};

/** Notas em sequência, separadas por `passo` segundos. */
const seq = (passo: number, ...freqs: number[]): Nota[] => freqs.map((freq, i) => ({ freq, atraso: i * passo }));

export const EFEITOS: Record<NomeEfeito, Efeito> = {
  // Muito frequentes: curtos e discretos.
  foco: { variantes: [seq(0, N.mi4), seq(0, N.sol4), seq(0, N.la4), seq(0, N.sol4)], timbre: "toque", dur: 0.085, ataque: 0.004, vol: 0.2, eco: 0.08 },
  limite: { variantes: [seq(0, N.mi3)], timbre: "toque", dur: 0.11, ataque: 0.005, vol: 0.21, eco: 0.02, corpo: 0.09 },
  // Frequentes: duas notas que sobem (seguir) ou descem (voltar).
  confirmar: { variantes: [seq(0.06, N.la4, N.mi5), seq(0.06, N.sol4, N.re5), seq(0.06, N.la4, N.re5)], timbre: "tecla", dur: 0.32, ataque: 0.004, vol: 0.32, eco: 0.24, corpo: 0.2 },
  voltar: { variantes: [seq(0.06, N.re5, N.la4), seq(0.06, N.do5, N.sol4)], timbre: "tecla", dur: 0.26, ataque: 0.005, vol: 0.26, eco: 0.18, corpo: 0.1 },
  painel: { variantes: [seq(0.045, N.re4, N.la4, N.re5), seq(0.045, N.mi4, N.la4, N.mi5)], timbre: "veludo", dur: 0.3, ataque: 0.014, vol: 0.26, eco: 0.34, sopro: "sobe" },
  aba: { variantes: [seq(0, N.do5), seq(0, N.re5), seq(0, N.la4)], timbre: "tecla", dur: 0.24, ataque: 0.005, vol: 0.21, eco: 0.22 },
  ligar: { variantes: [seq(0.065, N.re5, N.la5)], timbre: "tecla", dur: 0.26, ataque: 0.004, vol: 0.22, eco: 0.22, corpo: 0.12 },
  desligar: { variantes: [seq(0.065, N.la4, N.re4)], timbre: "tecla", dur: 0.22, ataque: 0.004, vol: 0.27, eco: 0.12, corpo: 0.12 },
  // Raros: podem durar mais e ter identidade.
  jogar: { variantes: [seq(0.08, N.re4, N.la4, N.re5, N.mi5, N.la5)], timbre: "cristal", dur: 0.9, ataque: 0.007, vol: 0.27, eco: 0.5, sopro: "sobe", corpo: 0.42, halo: [N.la3, N.re4, N.mi4, N.la4], destaque: true },
  sincronizado: { variantes: [seq(0.1, N.sol4, N.do5, N.mi5)], timbre: "cristal", dur: 0.85, ataque: 0.007, vol: 0.28, eco: 0.45, halo: [N.do4, N.mi4, N.sol4], destaque: true },
  sucesso: { variantes: [seq(0.09, N.do5, N.mi5)], timbre: "cristal", dur: 0.6, ataque: 0.006, vol: 0.28, eco: 0.36, destaque: true },
  aviso: { variantes: [seq(0.14, N.mi4, N.sol4, N.sol4)], timbre: "tecla", dur: 0.5, ataque: 0.01, vol: 0.32, eco: 0.3, destaque: true },
  erro: { variantes: [seq(0.14, N.mi4, N.do4)], timbre: "veludo", dur: 0.5, ataque: 0.008, vol: 0.44, eco: 0.24, corpo: 0.34, destaque: true },
  remover: { variantes: [seq(0.09, N.la3, N.mi3)], timbre: "tecla", dur: 0.3, ataque: 0.006, vol: 0.3, eco: 0.2, sopro: "desce", corpo: 0.16 },
};

/** Sons que se repetem muito em pouco tempo ficam mais baixos, até 45% do volume. */
export function atenuacao(repeticoes: number): number {
  return Math.max(0.45, 1 - Math.max(0, repeticoes) * 0.09);
}

export type Mesa = { seco: AudioNode; eco: AudioNode };

/** Monta a saída: limitador contra picos e uma sala média, gerada na hora. */
export function montarMesa(ctx: BaseAudioContext, destino: AudioNode): Mesa {
  const limite = ctx.createDynamicsCompressor();
  limite.threshold.value = -12;
  limite.ratio.value = 6;
  const agudos = filtrar(ctx, "lowpass", 5200, 0);
  agudos.connect(limite).connect(destino);
  const sala = ctx.createConvolver();
  sala.buffer = salao(ctx, 1.4);
  sala.connect(agudos);
  return { seco: agudos, eco: sala };
}

export type Ajuste = { variante?: number; ganho?: number; pan?: number; afinacao?: number };

/** Agenda um efeito. Serve para o app e para gerar o áudio fora do tempo real (testes). */
export function agendar(ctx: BaseAudioContext, mesa: Mesa, nome: NomeEfeito, t0: number, a: Ajuste = {}): void {
  const e = EFEITOS[nome];
  const notas = e.variantes[(a.variante ?? 0) % e.variantes.length];
  const ganho = a.ganho ?? 1;
  const pan = ctx.createStereoPanner();
  pan.pan.value = a.pan ?? 0;
  pan.connect(mesa.seco);
  if (e.eco > 0) {
    const envio = ctx.createGain();
    envio.gain.value = e.eco;
    pan.connect(envio).connect(mesa.eco);
  }
  const timbre: Timbre = TIMBRES[e.timbre];
  const afinacao = a.afinacao ?? 1;
  /** Um oscilador com o seu envelope: sobe até `vol` em `ataque` e some em `fim`. */
  const tocarOnda = (freq: number, ini: number, vol: number, ataque: number, dur: number, tipo: OscillatorType = "sine", destino: AudioNode = pan) => {
    const osc = ctx.createOscillator();
    osc.type = tipo;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.linearRampToValueAtTime(vol * ganho, ini + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
    osc.connect(g).connect(destino);
    osc.start(ini);
    osc.stop(ini + dur + 0.02);
    return osc;
  };
  for (const n of notas) {
    const ini = t0 + n.atraso;
    const freq = n.freq * afinacao;
    for (const [mult, vol, dur] of timbre.parciais) {
      const osc = tocarOnda(freq * mult, ini, e.vol * vol, e.ataque, e.dur * dur, timbre.onda);
      if (timbre.batida) {
        osc.frequency.setValueAtTime(freq * mult * timbre.batida, ini);
        osc.frequency.exponentialRampToValueAtTime(freq * mult, ini + 0.016);
      }
      if (timbre.fm) {
        const [razao, comeco, fim] = timbre.fm;
        const modulador = ctx.createOscillator();
        modulador.frequency.value = freq * razao;
        const indice = ctx.createGain();
        indice.gain.setValueAtTime(freq * comeco, ini);
        indice.gain.exponentialRampToValueAtTime(freq * fim, ini + e.dur * 0.6);
        modulador.connect(indice).connect(osc.frequency);
        modulador.start(ini);
        modulador.stop(ini + e.dur + 0.02);
      }
    }
  }
  if (e.corpo) {
    const osc = tocarOnda(130, t0, e.corpo, 0.004, 0.16);
    osc.frequency.setValueAtTime(130, t0);
    osc.frequency.exponentialRampToValueAtTime(62, t0 + 0.06);
  }
  if (e.halo) {
    const abrir = filtrar(ctx, "lowpass", 500, 0.5);
    abrir.frequency.setValueAtTime(500, t0);
    abrir.frequency.linearRampToValueAtTime(1800, t0 + 0.45);
    abrir.connect(pan);
    for (const freq of e.halo) for (const desafino of [0.996, 1.004]) tocarOnda(freq * afinacao * desafino, t0, 0.03, 0.3, e.dur + 0.35, "sawtooth", abrir);
  }
  if (e.sopro) {
    const dur = Math.min(0.45, e.dur + 0.1);
    const fonte = ctx.createBufferSource();
    fonte.buffer = ruido(ctx, dur);
    const banda = filtrar(ctx, "bandpass", 500, 0.8);
    const [de, ate] = e.sopro === "sobe" ? [350, 1100] : [900, 280];
    banda.frequency.setValueAtTime(de, t0);
    banda.frequency.exponentialRampToValueAtTime(ate, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.045 * ganho, t0 + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    fonte.connect(banda).connect(g).connect(pan);
    fonte.start(t0);
  }
}

/** Posição horizontal do elemento na tela vira uma leve diferença entre os lados. */
export function panDoElemento(el: Element | null | undefined): number {
  if (!el || typeof innerWidth === "undefined" || innerWidth === 0) return 0;
  const r = el.getBoundingClientRect();
  return Math.max(-1, Math.min(1, ((r.left + r.width / 2) / innerWidth) * 2 - 1)) * 0.35;
}

const CHAVE = "sgs.som";
/** Folga da música, em segundos: com o PC ocupado, um buffer curto falha e a música estala e engasga. */
const FOLGA_FUNDO = 0.2;

class Som {
  private config: ConfigSom = { ...PADRAO };
  private ctx: AudioContext | null = null;
  /** A música tem contexto próprio: ela precisa de folga, e os efeitos, de resposta imediata. */
  private ctxFundo: AudioContext | null = null;
  private gEfeitos: GainNode | null = null;
  private gFundo: GainNode | null = null;
  private gDestaque: GainNode | null = null;
  private musica: Musica | null = null;
  private desligar: number | undefined;
  private jogando = false;
  private escondida = false;
  /** Em silêncio até o app dizer que a janela está na tela: iniciado na bandeja, o WebView se diz visível. */
  private naBandeja = true;
  private mesa: Mesa | null = null;
  private ultimo: Partial<Record<NomeEfeito, number>> = {};
  private ultimoForte = Number.NEGATIVE_INFINITY;
  private ultimoMouse = Number.NEGATIVE_INFINITY;
  private recentes: number[] = [];
  private vez: Partial<Record<NomeEfeito, number>> = {};

  iniciar(): void {
    try {
      this.config = lerConfig(localStorage.getItem(CHAVE));
    } catch {
      this.config = { ...PADRAO };
    }
    this.escondida = document.hidden;
    // No Windows, o app libera o som ao abrir. Onde o navegador exige um gesto, o primeiro clique ou tecla libera.
    const liberar = () => {
      this.garantirContexto();
      this.aplicar();
    };
    addEventListener("pointerdown", liberar, { once: true });
    addEventListener("keydown", liberar, { once: true });
    addEventListener("pointermove", () => (this.ultimoMouse = performance.now()), { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      this.escondida = document.hidden;
      this.aplicar();
    });
  }

  /** Com a janela na bandeja, tudo fica em silêncio. Ao aparecer, a música começa sem esperar um clique. */
  definirNaBandeja(v: boolean): void {
    this.naBandeja = v;
    if (!v) this.garantirContexto();
    this.aplicar();
  }

  private foraDaTela(): boolean {
    return this.escondida || this.naBandeja;
  }

  obter(): ConfigSom {
    return { ...this.config };
  }

  definir(parcial: Partial<ConfigSom>): void {
    this.config = {
      ...this.config,
      ...parcial,
      volEfeitos: limitar(parcial.volEfeitos ?? this.config.volEfeitos),
      volFundo: limitar(parcial.volFundo ?? this.config.volFundo),
    };
    try {
      localStorage.setItem(CHAVE, JSON.stringify(this.config));
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
    this.garantirContexto();
    this.aplicar();
  }

  /** Com um jogo aberto, o fundo e os efeitos ficam em silêncio. */
  definirJogando(v: boolean): void {
    this.jogando = v;
    this.aplicar();
  }

  tocar(nome: NomeEfeito, el?: Element | null): void {
    const ctx = this.ctx;
    if (!this.config.efeitos || this.jogando || this.foraDaTela() || !ctx || !this.mesa) return;
    const agora = performance.now();
    if (ctx.state !== "running") {
      // Volta da suspensão (por exemplo, ao fechar o jogo): toca se for logo em seguida.
      void ctx.resume().then(() => {
        if (ctx.state === "running" && performance.now() - agora < 500) this.tocar(nome, el);
      });
      return;
    }
    const leve = nome === "foco" || nome === "limite";
    // Um clique dispara o som da ação e o som genérico: vale só o primeiro.
    const desdeForte = agora - this.ultimoForte;
    if (leve ? desdeForte < 140 : nome === "confirmar" && desdeForte < 90) return;
    const espera = nome === "limite" ? 260 : 70;
    if (agora - (this.ultimo[nome] ?? Number.NEGATIVE_INFINITY) < espera) return;
    this.ultimo[nome] = agora;
    if (!leve) this.ultimoForte = agora;

    this.recentes = this.recentes.filter((t) => agora - t < 2500);
    let ganho = atenuacao(this.recentes.length);
    this.recentes.push(agora);
    // Passar o mouse troca o foco o tempo todo: fica quase inaudível.
    if (nome === "foco" && agora - this.ultimoMouse < 60) ganho *= 0.4;

    const total = EFEITOS[nome].variantes.length;
    // Anda uma ou duas variações por vez: nunca repete a mesma em seguida.
    const variante = ((this.vez[nome] ?? -1) + (total > 2 && Math.random() < 0.35 ? 2 : 1)) % total;
    this.vez[nome] = variante;
    if (EFEITOS[nome].destaque && this.gDestaque && this.ctxFundo) {
      const g = this.gDestaque.gain;
      const t = this.ctxFundo.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.5, t, 0.05);
      g.setTargetAtTime(1, t + EFEITOS[nome].dur + 0.2, 0.5);
    }
    agendar(ctx, this.mesa, nome, ctx.currentTime + 0.005, {
      variante,
      ganho: ganho * (0.92 + Math.random() * 0.08),
      afinacao: 1 + (Math.random() - 0.5) * 0.006,
      pan: panDoElemento(el),
    });
  }

  private garantirContexto(): void {
    if (this.ctx || typeof AudioContext === "undefined") return;
    try {
      this.ctx = new AudioContext({ sampleRate: TAXA });
      this.ctxFundo = new AudioContext({ sampleRate: TAXA, latencyHint: FOLGA_FUNDO });
    } catch {
      return;
    }
    this.gEfeitos = this.ctx.createGain();
    this.gEfeitos.connect(this.ctx.destination);
    this.mesa = montarMesa(this.ctx, this.gEfeitos);
    this.gFundo = this.ctxFundo.createGain();
    this.gFundo.gain.value = 0;
    this.gFundo.connect(this.ctxFundo.destination);
    this.gDestaque = this.ctxFundo.createGain();
    this.gDestaque.connect(this.gFundo);
  }

  private aplicar(): void {
    const ctx = this.ctx;
    const fundo = this.ctxFundo;
    if (!ctx || !fundo || !this.gEfeitos || !this.gFundo) return;
    const silencio = this.jogando || this.foraDaTela();
    // Ao abrir o jogo, o som de abertura some aos poucos em vez de ser cortado no meio.
    this.gEfeitos.gain.cancelScheduledValues(ctx.currentTime);
    if (silencio) this.gEfeitos.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    else this.gEfeitos.gain.value = this.config.efeitos ? this.config.volEfeitos : 0;
    const querFundo = this.deveTocarFundo();
    // Sobe e desce devagar para não dar estalo.
    // Parte do volume deste instante: sem esse ponto, a rampa contaria desde a mudança anterior e saltaria.
    const volumeAtual = this.gFundo.gain.value;
    this.gFundo.gain.cancelScheduledValues(fundo.currentTime);
    this.gFundo.gain.setValueAtTime(volumeAtual, fundo.currentTime);
    this.gFundo.gain.linearRampToValueAtTime(querFundo ? this.config.volFundo : 0, fundo.currentTime + 1.5);
    if (querFundo && this.gDestaque) {
      this.musica ??= new Musica(fundo, this.gDestaque);
      this.musica.tocar();
    } else this.musica?.parar();
    if (this.deveTocarEfeitos()) void ctx.resume();
    if (querFundo) void fundo.resume();
    // Depois que o volume baixa, desliga o que não deve tocar, para não gastar CPU. Cada mudança recomeça a
    // espera: a de uma mudança anterior cortaria a descida no meio.
    window.clearTimeout(this.desligar);
    this.desligar = window.setTimeout(() => {
      if (!this.deveTocarEfeitos()) void ctx.suspend();
      if (!this.deveTocarFundo()) void fundo.suspend();
    }, 1800);
  }

  private deveTocarFundo(): boolean {
    return this.config.fundo && !this.jogando && !this.foraDaTela();
  }

  private deveTocarEfeitos(): boolean {
    return !this.jogando && !this.foraDaTela() && this.config.efeitos;
  }
}

export const som = new Som();
