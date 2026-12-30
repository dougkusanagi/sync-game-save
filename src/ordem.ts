import type { Game, ResumoConquistas } from "./api";
import { progressoDe } from "./conquistas";
import { duracao, haQuanto, tamanhoLegivel } from "./format";

export type OrdemLib = "recentes" | "instalados" | "nome" | "tempo" | "tamanho" | "conquistas";
export type Instalacao = { id: number; bytes: number; instalado_em: number };

export const ORDENS: [OrdemLib, string][] = [
  ["recentes", "Jogados recentemente"],
  ["instalados", "Instalados recentemente"],
  ["tempo", "Mais jogados"],
  ["conquistas", "Mais conquistas"],
  ["tamanho", "Maiores no disco"],
  ["nome", "Nome (A a Z)"],
];

/** A última partida, pelo app ou direto pela loja. */
export const ultimaPartida = (j: Game): number | null => Math.max(j.last_played_at ?? 0, j.jogado_na_loja ?? 0) || null;
/** A loja conta também o que foi jogado fora do app. Os dois tempos se sobrepõem, por isso não são somados. */
export const tempoDeJogo = (j: Game): number => Math.max(j.playtime_secs, j.tempo_na_loja ?? 0);

export type Dados = { instalacoes: Record<number, Instalacao>; resumos: Record<number, ResumoConquistas> };

function valor(j: Game, ordem: OrdemLib, { instalacoes, resumos }: Dados): number {
  switch (ordem) {
    case "recentes":
      return ultimaPartida(j) ?? 0;
    case "instalados":
      return instalacoes[j.id]?.instalado_em ?? 0;
    case "tempo":
      return tempoDeJogo(j);
    case "tamanho":
      return instalacoes[j.id]?.bytes ?? 0;
    case "conquistas":
      return progressoDe(j, resumos[j.id])?.pct ?? -1;
    default:
      return 0;
  }
}

const porNome = new Intl.Collator("pt-BR");

/** Do maior para o menor; quem não tem o dado fica no fim, por nome. */
export function ordenarJogos(jogos: Game[], ordem: OrdemLib, dados: Dados): Game[] {
  return [...jogos].sort((a, b) => valor(b, ordem, dados) - valor(a, ordem, dados) || porNome.compare(a.name, b.name));
}

/** O dado que explica a posição do jogo na lista; null quando o cartão já mostra o suficiente. */
export function dadoDaOrdem(j: Game, ordem: OrdemLib, { instalacoes }: Pick<Dados, "instalacoes">): string | null {
  const i = instalacoes[j.id];
  if (ordem === "recentes") return ultimaPartida(j) ? haQuanto(ultimaPartida(j)) : "Nunca jogado";
  if (ordem === "tempo") return tempoDeJogo(j) >= 60 ? duracao(tempoDeJogo(j)) : "Nunca jogado";
  if (ordem === "instalados") return i?.instalado_em ? haQuanto(i.instalado_em) : null;
  if (ordem === "tamanho") return i?.bytes ? tamanhoLegivel(i.bytes) : null;
  return null;
}

/** O Início e a Biblioteca lembram ordens separadas. */
export type TelaComOrdem = "inicio" | "biblioteca";
const chave = (tela: TelaComOrdem) => `sgs-ordem-${tela}`;

export function lerOrdem(tela: TelaComOrdem): OrdemLib {
  try {
    const v = localStorage.getItem(chave(tela));
    return ORDENS.find(([o]) => o === v)?.[0] ?? "recentes";
  } catch {
    return "recentes";
  }
}

export function guardarOrdem(tela: TelaComOrdem, o: OrdemLib) {
  try {
    localStorage.setItem(chave(tela), o);
  } catch {
    // Sem armazenamento, a escolha vale até fechar o app.
  }
}
