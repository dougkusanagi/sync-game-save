// Música ambiente, composta e sintetizada na hora (sem arquivos de áudio nem samples de terceiros).
// - Cada peça dura de 2 a 3 minutos e tem forma: começa aberta, ganha arpejo, chega ao auge, recua e respira.
// - A peça seguinte sorteia outros acordes, outro motivo e outro arpejo: não existe um loop para decorar.
// - O motivo volta com variações dentro da peça. É o que faz soar como música, e não como notas ao acaso.
// - Tudo fica nas notas de dó maior/lá menor, a escala dos efeitos da interface: qualquer clique combina.

/** A música e os efeitos não têm quase nada acima de 7 kHz: 24 kHz bastam e custam menos de metade da CPU. */
export const TAXA = 24000;

export const BPM = 72;
const TEMPO = 60 / BPM;
/** Cada acorde dura dois compassos de quatro tempos. */
export const TEMPOS_POR_ACORDE = 8;
export const DURACAO_ACORDE = TEMPOS_POR_ACORDE * TEMPO;

type Acorde = { baixo: number; notas: number[] };

/** Notas em números MIDI (60 = dó central), já distribuídas para um acorde deslizar até o próximo. */
export const PROGRESSOES: Acorde[][] = [
  // Horizonte: Fmaj9, Em7, Am9, G6sus
  [{ baixo: 41, notas: [57, 60, 64, 67] }, { baixo: 40, notas: [55, 59, 62, 67] }, { baixo: 45, notas: [55, 60, 64, 71] }, { baixo: 43, notas: [57, 60, 62, 67] }],
  // Noite: Am9, Dm9, Fmaj9, Em7
  [{ baixo: 45, notas: [55, 60, 64, 71] }, { baixo: 38, notas: [53, 57, 60, 64] }, { baixo: 41, notas: [57, 60, 64, 67] }, { baixo: 40, notas: [55, 59, 62, 67] }],
  // Céu: Cmaj9, Am11, Fmaj9, G13sus
  [{ baixo: 36, notas: [55, 59, 62, 64] }, { baixo: 45, notas: [55, 60, 62, 64] }, { baixo: 41, notas: [57, 60, 64, 67] }, { baixo: 43, notas: [53, 57, 60, 64] }],
  // Neblina: Dm9, G add9, Cmaj7/E, Fmaj7(#11)
  [{ baixo: 38, notas: [53, 57, 60, 64] }, { baixo: 43, notas: [55, 59, 62, 69] }, { baixo: 40, notas: [55, 60, 64, 71] }, { baixo: 41, notas: [57, 60, 64, 71] }],
  // Partida: Fmaj7/A, G/B, Cmaj9, Am7
  [{ baixo: 45, notas: [53, 57, 60, 64] }, { baixo: 47, notas: [55, 59, 62, 67] }, { baixo: 36, notas: [55, 59, 62, 64] }, { baixo: 45, notas: [55, 60, 64, 67] }],
];

/** Dezesseis passos por compasso: o número é a nota do acorde (da grave à aguda); null é silêncio. */
const ARPEJOS: (number | null)[][] = [
  [0, null, 2, null, 1, null, 3, null, 2, null, 4, null, 3, null, 1, null],
  [0, null, null, 2, null, null, 3, null, null, 1, null, null, 4, null, 2, null],
  [0, 2, null, 3, null, 1, null, null, 4, null, 2, null, 3, null, null, null],
  [3, null, null, 1, null, 2, null, null, 4, null, null, 2, null, 1, null, null],
];

/** Motivos: início e duração em tempos, e o grau em passos da escala a partir da nota de apoio. */
const MOTIVOS: { t: number; grau: number; dur: number }[][] = [
  [{ t: 0, grau: 0, dur: 1.5 }, { t: 1.5, grau: 1, dur: 0.5 }, { t: 2, grau: 2, dur: 2.5 }, { t: 5, grau: 1, dur: 2 }],
  [{ t: 0.5, grau: 2, dur: 1 }, { t: 1.5, grau: 1, dur: 1 }, { t: 2.5, grau: 0, dur: 3 }],
  [{ t: 0, grau: 0, dur: 1 }, { t: 1, grau: 2, dur: 2 }, { t: 3, grau: 3, dur: 1 }, { t: 4, grau: 1, dur: 3 }],
  [{ t: 1, grau: 3, dur: 1.5 }, { t: 2.5, grau: 2, dur: 0.5 }, { t: 3, grau: 1, dur: 2 }, { t: 6, grau: 0, dur: 2 }],
];

/** Lá menor pentatônico no registro da melodia: a mesma escala dos efeitos. */
const PENTATONICA = [64, 67, 69, 72, 74, 76, 79, 81, 84];

type Movimento = {
  /** Usa a segunda progressão da peça, para mudar de cor no meio do caminho. */
  contraste?: boolean;
  brilho: number;
  baixo: number;
  /** Volume no começo e no fim do movimento: as camadas entram e saem aos poucos. */
  arpejo: [number, number];
  melodia: number;
  sinos: number;
  pulso: number;
};

export const MOVIMENTOS: Record<string, Movimento> = {
  aurora: { brilho: 0.35, baixo: 0.5, arpejo: [0, 0], melodia: 0, sinos: 0.8, pulso: 0 },
  corrente: { brilho: 0.55, baixo: 0.8, arpejo: [0.35, 0.85], melodia: 0, sinos: 0.3, pulso: 0 },
  auge: { brilho: 0.9, baixo: 1, arpejo: [0.85, 0.9], melodia: 1, sinos: 0, pulso: 1 },
  mare: { contraste: true, brilho: 0.5, baixo: 0.7, arpejo: [0.45, 0.1], melodia: 0.85, sinos: 0, pulso: 0 },
  respiro: { contraste: true, brilho: 0.2, baixo: 0.35, arpejo: [0, 0], melodia: 0, sinos: 1, pulso: 0 },
};

/** Formas da peça. Uma delas não tem auge: a calma também precisa variar. */
const FORMAS: (keyof typeof MOVIMENTOS)[][] = [
  ["aurora", "corrente", "auge", "mare", "respiro"],
  ["aurora", "mare", "corrente", "auge", "respiro"],
  ["aurora", "corrente", "mare", "respiro"],
  ["corrente", "auge", "mare", "corrente", "auge", "respiro"],
];

export type Voz = "acorde" | "baixo" | "arpejo" | "melodia" | "sino" | "pulso" | "chiado";
/** `t` e `dur` em tempos, a partir do início do trecho; `vol` de 0 a 1. */
export type NotaMusical = { voz: Voz; midi: number; t: number; dur: number; vol: number; pan: number };
export type Trecho = { peca: number; movimento: string; brilho: number; notas: NotaMusical[] };

const doAcorde = (midi: number, a: Acorde) => [a.baixo, ...a.notas].some((n) => (n - midi) % 12 === 0);

/** Sorteia um índice diferente do anterior. */
function outro(total: number, anterior: number, sorteio: () => number): number {
  if (anterior < 0) return Math.floor(sorteio() * total);
  return (anterior + 1 + Math.floor(sorteio() * (total - 1))) % total;
}

/** Nota da escala, no acorde, mais próxima do índice pedido. */
function apoio(indice: number, a: Acorde): number {
  for (let d = 0; d < PENTATONICA.length; d++) {
    for (const i of [indice - d, indice + d]) if (i >= 0 && i < PENTATONICA.length && doAcorde(PENTATONICA[i], a)) return i;
  }
  return indice;
}

/** Compõe sem fim, um acorde por vez. Com o mesmo sorteio, a música é a mesma. */
export function* compor(sorteio: () => number = Math.random): Generator<Trecho, never> {
  let forma = -1;
  let base = -1;
  let motivo = -1;
  let desenho = -1;
  for (let peca = 0; ; peca++) {
    // A primeira peça sempre abre com calma: a pessoa acabou de entrar no app.
    forma = peca === 0 ? 0 : outro(FORMAS.length, forma, sorteio);
    base = outro(PROGRESSOES.length, base, sorteio);
    const segunda = outro(PROGRESSOES.length, base, sorteio);
    motivo = outro(MOTIVOS.length, motivo, sorteio);
    desenho = outro(ARPEJOS.length, desenho, sorteio);
    for (const nome of FORMAS[forma]) {
      const m = MOVIMENTOS[nome];
      const acordes = PROGRESSOES[m.contraste ? segunda : base];
      for (const [k, acorde] of acordes.entries()) {
        const notas: NotaMusical[] = [];
        const arpejo = m.arpejo[0] + ((m.arpejo[1] - m.arpejo[0]) * k) / (acordes.length - 1);

        acorde.notas.forEach((midi, i) => notas.push({ voz: "acorde", midi, t: 0, dur: TEMPOS_POR_ACORDE, vol: 1, pan: (i / (acorde.notas.length - 1) - 0.5) * 1.1 }));
        notas.push({ voz: "baixo", midi: acorde.baixo, t: 0, dur: TEMPOS_POR_ACORDE - 0.5, vol: m.baixo, pan: 0 });

        if (arpejo > 0) {
          const escada = [...acorde.notas.map((n) => n + 12), acorde.notas[0] + 24];
          for (let passo = 0; passo < TEMPOS_POR_ACORDE * 4; passo++) {
            const grau = ARPEJOS[desenho][passo % 16];
            // Alguns silêncios, e um acento no começo de cada tempo, para não soar como máquina.
            if (grau === null || (passo > 0 && sorteio() < 0.14)) continue;
            const acento = passo % 16 === 0 ? 1 : passo % 4 === 0 ? 0.8 : 0.6;
            notas.push({ voz: "arpejo", midi: escada[grau], t: passo / 4, dur: 0.9, vol: arpejo * acento * (0.85 + sorteio() * 0.15), pan: (sorteio() - 0.5) * 0.9 });
          }
        }

        if (m.melodia > 0) {
          // Pergunta, resposta um pouco mais alta, pergunta de novo e um fecho longo.
          const centro = apoio(k === 1 ? 4 : 3, acorde);
          const frase = k === 3 ? [{ t: 0, grau: 0, dur: 5 }] : MOTIVOS[motivo];
          for (const [i, n] of frase.entries()) {
            if (i > 0 && i < frase.length - 1 && sorteio() < 0.15) continue;
            let indice = Math.min(PENTATONICA.length - 1, centro + n.grau);
            // Notas longas descansam no acorde; as curtas podem passar por fora.
            if (n.dur >= 1.5) indice = apoio(indice, acorde);
            notas.push({ voz: "melodia", midi: PENTATONICA[indice], t: n.t, dur: n.dur, vol: m.melodia * (i === 0 ? 1 : 0.8), pan: -0.12 });
          }
        }

        if (m.sinos > 0) {
          const quantos = 1 + Math.floor(sorteio() * 2);
          for (let i = 0; i < quantos; i++) {
            const indice = apoio(3 + Math.floor(sorteio() * 5), acorde);
            notas.push({ voz: "sino", midi: PENTATONICA[indice], t: 1.5 + i * 3 + Math.floor(sorteio() * 4) / 2, dur: 3, vol: m.sinos * (0.6 + sorteio() * 0.4), pan: (sorteio() - 0.5) * 1.4 });
          }
        }

        if (m.pulso > 0) {
          for (const t of [0, 2.5, 4, 6.5]) notas.push({ voz: "pulso", midi: 33, t, dur: 0.5, vol: m.pulso * (t % 4 === 0 ? 1 : 0.6), pan: 0 });
          for (let t = 0.5; t < TEMPOS_POR_ACORDE; t++) notas.push({ voz: "chiado", midi: 0, t, dur: 0.1, vol: m.pulso * (0.6 + sorteio() * 0.4), pan: t % 2 < 1 ? 0.35 : -0.35 });
        }
        yield { peca, movimento: nome, brilho: m.brilho, notas };
      }
    }
  }
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function ruido(ctx: BaseAudioContext, segundos: number, canais = 1): AudioBuffer {
  const b = ctx.createBuffer(canais, Math.ceil(ctx.sampleRate * segundos), ctx.sampleRate);
  for (let c = 0; c < canais; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return b;
}

/** Resposta de uma sala: a cauda vai escurecendo, como num espaço de verdade. */
export function salao(ctx: BaseAudioContext, segundos: number): AudioBuffer {
  const b = ruido(ctx, segundos, 2);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let suave = 0;
    for (let i = 0; i < d.length; i++) {
      const x = i / d.length;
      suave += (d[i] - suave) * (0.42 * (1 - x) ** 2 + 0.03);
      d[i] = suave * (1 - x) ** 3 * Math.min(1, i / (ctx.sampleRate * 0.02));
    }
  }
  return b;
}

/** Filtro recalculado a cada bloco, e não a cada amostra: soa igual e custa bem menos. */
export function filtrar(ctx: BaseAudioContext, tipo: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = tipo;
  f.frequency.automationRate = "k-rate";
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

const volume = (ctx: BaseAudioContext, valor: number) => {
  const g = ctx.createGain();
  g.gain.value = valor;
  return g;
};

/** Movimento lento de um parâmetro, em volta do valor dele. */
const oscilar = (ctx: BaseAudioContext, alvo: AudioParam, freq: number, amplitude: number) => {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = freq;
  lfo.connect(volume(ctx, amplitude)).connect(alvo);
  lfo.start();
};

/** O que roda em tempo real: o limitador, por onde passam os trechos prontos, e um sopro contínuo. */
export function montarSaida(ctx: BaseAudioContext, destino: AudioNode): AudioNode {
  const limite = ctx.createDynamicsCompressor();
  limite.threshold.value = -14;
  limite.ratio.value = 4;
  limite.attack.value = 0.02;
  limite.release.value = 0.4;
  limite.connect(volume(ctx, 2)).connect(destino);

  // Ar: um sopro quase imperceptível, que se move e tira a sensação de som parado.
  const ar = ctx.createBufferSource();
  ar.buffer = ruido(ctx, 7, 2);
  ar.loop = true;
  const banda = filtrar(ctx, "bandpass", 900, 0.7);
  oscilar(ctx, banda.frequency, 0.031, 450);
  const ventoinha = volume(ctx, 0.006);
  oscilar(ctx, ventoinha.gain, 0.057, 0.004);
  ar.connect(banda).connect(ventoinha).connect(limite);
  ar.start();
  return limite;
}

export type Orquestra = { ctx: BaseAudioContext; acordes: AudioNode; pulsar: AudioParam; direto: AudioNode; eco: AudioNode; sala: AudioNode; chiado: AudioBuffer };
/** Sala e chiado são iguais em todos os trechos: gerados uma vez, evitam que o timbre mude de um para outro. */
export type Acustica = { sala: AudioBuffer; chiado: AudioBuffer };
export const criarAcustica = (ctx: BaseAudioContext): Acustica => ({ sala: salao(ctx, 2.8), chiado: ruido(ctx, 0.2) });

/** Monta os instrumentos de um trecho: coro, eco de um lado ao outro e sala. */
export function montarOrquestra(ctx: BaseAudioContext, destino: AudioNode, acustica: Acustica): Orquestra {
  const no = (valor: number) => volume(ctx, valor);
  const agudos = filtrar(ctx, "lowpass", 7000, 0);
  agudos.connect(destino);
  const direto = no(1);
  direto.connect(agudos);

  const sala = ctx.createConvolver();
  sala.buffer = acustica.sala;
  // Sem os graves na reverberação, o conjunto fica limpo.
  const semGraves = filtrar(ctx, "highpass", 180, 1);
  sala.connect(semGraves).connect(no(0.9)).connect(agudos);

  // Eco de três semicolcheias, que alterna os lados e volta mais escuro a cada vez.
  const eco = no(1);
  const lados = ctx.createChannelMerger(2);
  const esquerda = ctx.createDelay(2);
  const direita = ctx.createDelay(2);
  esquerda.delayTime.value = direita.delayTime.value = TEMPO * 0.75;
  const escurecer = filtrar(ctx, "lowpass", 2000, 0);
  eco.connect(esquerda).connect(no(0.6)).connect(direita).connect(escurecer).connect(no(0.55)).connect(esquerda);
  esquerda.connect(lados, 0, 0);
  direita.connect(lados, 0, 1);
  const retorno = no(0.5);
  lados.connect(retorno).connect(agudos);
  retorno.connect(no(0.35)).connect(sala);

  // Os acordes passam por um filtro que abre e fecha bem devagar e por um coro, que dá largura.
  const acordes = filtrar(ctx, "lowpass", 1900, 0.4);
  oscilar(ctx, acordes.frequency, 0.043, 700);
  const ganhoAcordes = no(1);
  acordes.connect(ganhoAcordes).connect(no(0.6)).connect(direto);
  for (const [atraso, freq, pan] of [[0.017, 0.31, -0.9], [0.023, 0.23, 0.9]]) {
    const coro = ctx.createDelay(0.1);
    coro.delayTime.value = atraso;
    oscilar(ctx, coro.delayTime, freq, 0.004);
    const lado = ctx.createStereoPanner();
    lado.pan.value = pan;
    ganhoAcordes.connect(coro).connect(lado).connect(no(0.5)).connect(direto);
  }
  ganhoAcordes.connect(no(0.55)).connect(sala);

  return { ctx, acordes, pulsar: ganhoAcordes.gain, direto, eco, sala, chiado: acustica.chiado };
}

/** Agenda as notas de um trecho a partir de `t0`. */
function tocarTrecho(o: Orquestra, trecho: Trecho, t0: number): void {
  for (const n of trecho.notas) {
    // Pequenos desvios de tempo, como os de quem toca; o pulso e os acordes ficam firmes.
    const solta = n.voz === "arpejo" || n.voz === "melodia" || n.voz === "sino";
    tocarNota(o, n, t0 + n.t * TEMPO + (solta ? Math.random() * 0.014 : 0), trecho.brilho);
  }
}

function tocarNota({ ctx, acordes, pulsar, direto, eco, sala, chiado }: Orquestra, n: NotaMusical, t: number, brilho: number): void {
  const dur = n.dur * TEMPO;
  const freq = hz(n.midi);
  const pan = ctx.createStereoPanner();
  pan.pan.value = n.pan;
  const enviar = (destino: AudioNode, quanto: number) => {
    const g = ctx.createGain();
    g.gain.value = quanto;
    pan.connect(g).connect(destino);
  };
  /** Toca uma onda com o envelope: sobe até `vol` em `ataque` e some em `fim` segundos. */
  const onda = (tipo: OscillatorType, f: number, vol: number, ataque: number, fim: number, destino: AudioNode = pan) => {
    const osc = ctx.createOscillator();
    osc.type = tipo;
    osc.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + fim);
    osc.connect(g).connect(destino);
    osc.start(t);
    osc.stop(t + fim + 0.05);
    return osc;
  };

  switch (n.voz) {
    case "acorde": {
      pan.connect(acordes);
      const filtro = filtrar(ctx, "lowpass", 1000, 0.6);
      const fecho = 380 + brilho * 500;
      filtro.frequency.setValueAtTime(fecho, t);
      filtro.frequency.linearRampToValueAtTime(fecho + 350 + brilho * 1100, t + dur * 0.55);
      filtro.frequency.linearRampToValueAtTime(fecho, t + dur + 3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.025 * n.vol, t + 2.2);
      g.gain.setValueAtTime(0.025 * n.vol, t + dur - 0.4);
      // Some enquanto o próximo acorde chega: os dois se misturam.
      g.gain.setTargetAtTime(0, t + dur - 0.4, 0.9);
      filtro.connect(g).connect(pan);
      for (const desafino of [-8, 7]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = freq;
        osc.detune.value = desafino + (Math.random() - 0.5) * 3;
        osc.connect(filtro);
        osc.start(t);
        osc.stop(t + dur + 5);
      }
      break;
    }
    case "baixo": {
      pan.connect(direto);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(n.vol, t + 0.5);
      g.gain.setTargetAtTime(0, t + dur - 0.6, 0.35);
      g.connect(pan);
      // O segundo harmônico deixa o baixo presente em alto-falante de notebook.
      for (const [mult, vol] of [[1, 0.055], [2, 0.026]]) {
        const osc = ctx.createOscillator();
        osc.frequency.value = freq * mult;
        const v = ctx.createGain();
        v.gain.value = vol;
        osc.connect(v).connect(g);
        osc.start(t);
        osc.stop(t + dur + 2);
      }
      break;
    }
    case "arpejo": {
      enviar(direto, 0.8);
      enviar(eco, 0.5);
      enviar(sala, 0.3);
      const filtro = filtrar(ctx, "lowpass", 1000, 1.5);
      filtro.frequency.setValueAtTime(1100 + brilho * 2000 * n.vol, t);
      filtro.frequency.exponentialRampToValueAtTime(700, t + 0.4);
      filtro.connect(pan);
      onda("triangle", freq, 0.19 * n.vol, 0.006, dur, filtro);
      onda("sawtooth", freq, 0.045 * n.vol, 0.006, dur * 0.7, filtro);
      break;
    }
    case "melodia": {
      // Piano elétrico: a modulação dá o brilho do ataque e logo some, e fica só o corpo.
      enviar(direto, 0.85);
      enviar(eco, 0.3);
      enviar(sala, 0.5);
      const cauda = dur + 1.4;
      const corpo = onda("sine", freq, 0.15 * n.vol, 0.012, cauda);
      const modulador = ctx.createOscillator();
      modulador.frequency.value = freq * 2;
      const indice = ctx.createGain();
      indice.gain.setValueAtTime(freq * 0.9, t);
      indice.gain.exponentialRampToValueAtTime(freq * 0.08, t + 0.6);
      modulador.connect(indice).connect(corpo.frequency);
      modulador.start(t);
      modulador.stop(t + cauda + 0.05);
      onda("sine", freq * 1.003, 0.06 * n.vol, 0.02, cauda);
      break;
    }
    case "sino":
      enviar(direto, 0.35);
      enviar(eco, 0.45);
      enviar(sala, 0.8);
      onda("sine", freq, 0.15 * n.vol, 0.01, dur);
      onda("sine", freq * 2, 0.036 * n.vol, 0.006, dur * 0.6);
      onda("sine", freq * 3.01, 0.01 * n.vol, 0.004, dur * 0.3);
      break;
    case "pulso": {
      pan.connect(direto);
      const osc = onda("sine", 88, 0.2 * n.vol, 0.008, 0.38);
      osc.frequency.setValueAtTime(88, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.1);
      // Os acordes cedem um pouco a cada pulso, e o conjunto parece respirar.
      pulsar.setTargetAtTime(1 - 0.22 * n.vol, t, 0.02);
      pulsar.setTargetAtTime(1, t + 0.12, 0.22);
      break;
    }
    case "chiado": {
      enviar(direto, 1);
      enviar(sala, 0.4);
      const fonte = ctx.createBufferSource();
      fonte.buffer = chiado;
      const filtro = filtrar(ctx, "bandpass", 5200, 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.018 * n.vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      fonte.connect(filtro).connect(g).connect(pan);
      fonte.start(t);
      fonte.stop(t + 0.12);
      break;
    }
  }
}

/** O que ainda soa depois do trecho (eco, sala, fim do acorde) e se mistura ao começo do seguinte. */
const CAUDA = 6;

/** Calcula o áudio de um trecho, com a cauda, sem prazo: um PC ocupado atrasa a conta, mas não corta o som. */
export async function renderizar(trecho: Trecho, acustica: Acustica): Promise<AudioBuffer> {
  const total = DURACAO_ACORDE + CAUDA;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * TAXA), TAXA);
  const saida = volume(ctx, 1);
  saida.gain.setValueAtTime(1, total - 1);
  saida.gain.linearRampToValueAtTime(0, total);
  saida.connect(ctx.destination);
  tocarTrecho(montarOrquestra(ctx, saida, acustica), trecho, 0);
  return ctx.startRendering();
}

/**
 * Toca a música sem parar num AudioContext. Cada trecho é calculado antes, fora do tempo real, e a thread de
 * áudio só toca o resultado. Sintetizar ao vivo gastava até 20% de um núcleo e engasgava com o PC ocupado.
 */
export class Musica {
  private saida: AudioNode;
  private acustica: Acustica;
  private partitura = compor();
  private proximo = 0;
  private relogio: number | null = null;
  private compondo = false;

  constructor(
    private ctx: AudioContext,
    destino: AudioNode,
  ) {
    this.saida = montarSaida(ctx, destino);
    this.acustica = criarAcustica(ctx);
  }

  tocar(): void {
    if (this.relogio !== null) return;
    this.relogio = window.setInterval(() => void this.adiantar(), 1000);
    void this.adiantar();
  }

  /** Para de compor. O que já está pronto termina sozinho; quem chama baixa o volume. */
  parar(): void {
    if (this.relogio !== null) window.clearInterval(this.relogio);
    this.relogio = null;
  }

  /** Mantém pelo menos um acorde inteiro pronto à frente. Com o contexto suspenso o tempo não anda, e nada se acumula. */
  private async adiantar(): Promise<void> {
    if (this.compondo) return;
    this.compondo = true;
    try {
      while (this.relogio !== null && this.proximo < this.ctx.currentTime + DURACAO_ACORDE) {
        const fonte = this.ctx.createBufferSource();
        fonte.buffer = await renderizar(this.partitura.next().value, this.acustica);
        fonte.connect(this.saida);
        // Pequena folga só quando a música começa ou ficou para trás.
        if (this.proximo < this.ctx.currentTime) this.proximo = this.ctx.currentTime + 0.1;
        fonte.start(this.proximo);
        this.proximo += DURACAO_ACORDE;
      }
    } finally {
      this.compondo = false;
    }
  }
}
