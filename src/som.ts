// Som da interface, sintetizado com WebAudio (criado do zero; nenhum sample de terceiros).
// - Efeitos: notas de marimba e vidro, todas na escala do fundo. Os frequentes são curtos e baixos;
//   só os raros (abrir o jogo, save enviado) têm mais presença.
// - Contra o cansaço: variações, posição na tela e volume menor quando o som se repete.
// - Fundo: acorde contínuo que troca uma nota por vez, com sinos esparsos, sem batida.
// - Volume baixo por padrão, controles separados, e silêncio com o jogo aberto ou a janela escondida.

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

/** Cada timbre é uma soma de parciais: múltiplo da nota, volume e duração relativos. */
const TIMBRES = {
  madeira: [[1, 1, 1], [3.9, 0.1, 0.25]],
  marimba: [[1, 1, 1], [4, 0.16, 0.3]],
  vidro: [[1, 1, 1], [2, 0.2, 0.7], [3.01, 0.05, 0.4]],
} as const;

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
};

/** Notas em sequência, separadas por `passo` segundos. */
const seq = (passo: number, ...freqs: number[]): Nota[] => freqs.map((freq, i) => ({ freq, atraso: i * passo }));

export const EFEITOS: Record<NomeEfeito, Efeito> = {
  // Muito frequentes: curtos e discretos.
  foco: { variantes: [seq(0, N.mi4), seq(0, N.sol4), seq(0, N.la4), seq(0, N.sol4)], timbre: "madeira", dur: 0.07, ataque: 0.004, vol: 0.2, eco: 0.04 },
  limite: { variantes: [seq(0, N.mi3)], timbre: "madeira", dur: 0.08, ataque: 0.006, vol: 0.22, eco: 0 },
  // Frequentes: duas notas que sobem (seguir) ou descem (voltar).
  confirmar: { variantes: [seq(0.055, N.la4, N.mi5), seq(0.055, N.sol4, N.re5), seq(0.055, N.la4, N.re5)], timbre: "marimba", dur: 0.2, ataque: 0.004, vol: 0.42, eco: 0.14 },
  voltar: { variantes: [seq(0.055, N.re5, N.la4), seq(0.055, N.do5, N.sol4)], timbre: "marimba", dur: 0.17, ataque: 0.004, vol: 0.34, eco: 0.1 },
  painel: { variantes: [seq(0.05, N.re4, N.la4), seq(0.05, N.mi4, N.la4)], timbre: "vidro", dur: 0.28, ataque: 0.012, vol: 0.32, eco: 0.22, sopro: "sobe" },
  aba: { variantes: [seq(0, N.do5), seq(0, N.re5), seq(0, N.la4)], timbre: "vidro", dur: 0.16, ataque: 0.005, vol: 0.28, eco: 0.14 },
  ligar: { variantes: [seq(0.06, N.re5, N.la5)], timbre: "marimba", dur: 0.16, ataque: 0.004, vol: 0.32, eco: 0.12 },
  desligar: { variantes: [seq(0.06, N.la4, N.re4)], timbre: "marimba", dur: 0.16, ataque: 0.004, vol: 0.32, eco: 0.08 },
  // Raros: podem durar mais e ter identidade.
  jogar: { variantes: [seq(0.075, N.re4, N.la4, N.re5, N.mi5, N.la5)], timbre: "vidro", dur: 0.8, ataque: 0.008, vol: 0.34, eco: 0.35, sopro: "sobe" },
  sincronizado: { variantes: [seq(0.1, N.sol4, N.do5, N.mi5)], timbre: "vidro", dur: 0.7, ataque: 0.008, vol: 0.32, eco: 0.32 },
  sucesso: { variantes: [seq(0.08, N.do5, N.mi5)], timbre: "vidro", dur: 0.4, ataque: 0.006, vol: 0.32, eco: 0.24 },
  aviso: { variantes: [seq(0.12, N.mi4, N.sol4)], timbre: "vidro", dur: 0.4, ataque: 0.01, vol: 0.34, eco: 0.2 },
  erro: { variantes: [seq(0.12, N.mi4, N.do4)], timbre: "marimba", dur: 0.34, ataque: 0.008, vol: 0.46, eco: 0.14 },
  remover: { variantes: [seq(0.08, N.la3, N.mi3)], timbre: "marimba", dur: 0.28, ataque: 0.006, vol: 0.44, eco: 0.1, sopro: "desce" },
};

/** Sons que se repetem muito em pouco tempo ficam mais baixos, até 45% do volume. */
export function atenuacao(repeticoes: number): number {
  return Math.max(0.45, 1 - Math.max(0, repeticoes) * 0.09);
}

export type Mesa = { seco: AudioNode; eco: AudioNode };

/** Monta a saída: limitador contra picos e uma sala pequena, gerada na hora. */
export function montarMesa(ctx: BaseAudioContext, destino: AudioNode): Mesa {
  const limite = ctx.createDynamicsCompressor();
  limite.threshold.value = -12;
  limite.ratio.value = 6;
  const agudos = ctx.createBiquadFilter();
  agudos.type = "lowpass";
  agudos.frequency.value = 3200;
  agudos.connect(limite).connect(destino);
  const sala = ctx.createConvolver();
  const n = Math.floor(ctx.sampleRate * 0.9);
  const impulso = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = impulso.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.5;
  }
  sala.buffer = impulso;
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
  for (const n of notas) {
    for (const [mult, vol, dur] of TIMBRES[e.timbre]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const ini = t0 + n.atraso;
      const fim = ini + e.dur * dur;
      osc.frequency.value = n.freq * mult * (a.afinacao ?? 1);
      g.gain.setValueAtTime(0.0001, ini);
      g.gain.linearRampToValueAtTime(e.vol * vol * ganho, ini + e.ataque);
      g.gain.exponentialRampToValueAtTime(0.0001, fim);
      osc.connect(g).connect(pan);
      osc.start(ini);
      osc.stop(fim + 0.02);
    }
  }
  if (e.sopro) {
    const dur = Math.min(0.45, e.dur + 0.1);
    const fonte = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    fonte.buffer = buf;
    const banda = ctx.createBiquadFilter();
    banda.type = "bandpass";
    banda.Q.value = 0.8;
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

class Som {
  private config: ConfigSom = { ...PADRAO };
  private ctx: AudioContext | null = null;
  private gEfeitos: GainNode | null = null;
  private gFundo: GainNode | null = null;
  private fundoIniciado = false;
  private jogando = false;
  private escondida = false;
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
    // O navegador só libera áudio depois de um gesto do usuário.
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
    if (!this.config.efeitos || this.jogando || this.escondida || !ctx || !this.mesa) return;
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
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.gEfeitos = this.ctx.createGain();
    this.gEfeitos.connect(this.ctx.destination);
    this.mesa = montarMesa(this.ctx, this.gEfeitos);
    this.gFundo = this.ctx.createGain();
    this.gFundo.gain.value = 0;
    this.gFundo.connect(this.ctx.destination);
  }

  private aplicar(): void {
    const ctx = this.ctx;
    if (!ctx || !this.gEfeitos || !this.gFundo) return;
    const silencio = this.jogando || this.escondida;
    this.gEfeitos.gain.value = this.config.efeitos && !silencio ? this.config.volEfeitos : 0;
    const querFundo = this.config.fundo && !silencio;
    // Sobe e desce devagar para não dar estalo.
    // Parte do volume deste instante: sem esse ponto, a rampa contaria desde a mudança anterior e saltaria.
    const volumeAtual = this.gFundo.gain.value;
    this.gFundo.gain.cancelScheduledValues(ctx.currentTime);
    this.gFundo.gain.setValueAtTime(volumeAtual, ctx.currentTime);
    this.gFundo.gain.linearRampToValueAtTime(querFundo ? this.config.volFundo : 0, ctx.currentTime + 1.5);
    if (querFundo) this.iniciarFundo();
    if (this.deveTocar()) void ctx.resume();
    else {
      // Suspende só quando nada deve tocar, para não gastar CPU. O estado pode mudar na espera.
      window.setTimeout(() => {
        if (!this.deveTocar()) void ctx.suspend();
      }, 1800);
    }
  }

  private deveTocar(): boolean {
    return !this.jogando && !this.escondida && (this.config.efeitos || this.config.fundo);
  }

  /** Acorde de 4 vozes graves. A cada 16–30 s, uma voz some, troca de nota e volta. */
  private iniciarFundo(): void {
    if (this.fundoIniciado || !this.ctx || !this.gFundo) return;
    this.fundoIniciado = true;
    const ctx = this.ctx;
    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = 900;
    filtro.connect(this.gFundo);
    const vozes = [
      { notas: [110, 98], g: ctx.createGain(), oscs: [] as OscillatorNode[] },
      { notas: [N.mi3, 146.83, N.sol3], g: ctx.createGain(), oscs: [] as OscillatorNode[] },
      { notas: [N.la3, N.do4, N.sol3], g: ctx.createGain(), oscs: [] as OscillatorNode[] },
      { notas: [N.mi4, N.re4, N.do4], g: ctx.createGain(), oscs: [] as OscillatorNode[] },
    ];
    for (const v of vozes) {
      v.g.connect(filtro);
      for (const desafino of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.frequency.value = v.notas[0];
        osc.detune.value = desafino;
        const g = ctx.createGain();
        g.gain.value = 0.05;
        // Respiração lenta do volume (um ciclo a cada 12–30 s).
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 1 / (12 + Math.random() * 18);
        const prof = ctx.createGain();
        prof.gain.value = 0.035;
        lfo.connect(prof).connect(g.gain);
        osc.connect(g).connect(v.g);
        osc.start();
        lfo.start();
        v.oscs.push(osc);
      }
    }
    const trocar = () => {
      if (ctx.state === "running") {
        const v = vozes[Math.floor(Math.random() * vozes.length)];
        const nota = v.notas[Math.floor(Math.random() * v.notas.length)];
        const t = ctx.currentTime;
        v.g.gain.cancelScheduledValues(t);
        v.g.gain.setValueAtTime(v.g.gain.value, t);
        v.g.gain.linearRampToValueAtTime(0, t + 5);
        for (const o of v.oscs) o.frequency.setValueAtTime(nota, t + 5);
        v.g.gain.linearRampToValueAtTime(1, t + 11);
      }
      window.setTimeout(trocar, 16000 + Math.random() * 14000);
    };
    window.setTimeout(trocar, 16000);
    // Sinos bem baixos e esparsos, para o acorde não parecer parado.
    const sinos = montarMesa(ctx, this.gFundo);
    const sino = () => {
      if (ctx.state === "running") agendar(ctx, sinos, "aba", ctx.currentTime + 0.02, { variante: Math.floor(Math.random() * 3), ganho: 0.5, afinacao: 0.5, pan: Math.random() - 0.5 });
      window.setTimeout(sino, 14000 + Math.random() * 22000);
    };
    window.setTimeout(sino, 12000);
  }
}

export const som = new Som();
