import type { Game } from "./api";
import { ordenarJogos, ultimaPartida, type Dados, type OrdemLib } from "./ordem";

/** Quantos jogos cabem no Início. Os demais ficam na Biblioteca. */
const NO_INICIO = 12;

/** Jogos do Início: os primeiros da ordem escolhida, que começa nos últimos jogados. O destaque entra na lista mesmo se for antigo. */
export function jogosDoInicio(jogos: Game[], destaque: Game | null, por: OrdemLib, dados: Dados): Game[] {
  // Entre os nunca jogados, o adicionado por último vem antes.
  const ordem = por !== "recentes" ? ordenarJogos(jogos, por, dados) : [...jogos].sort((a, b) => (ultimaPartida(b) ?? -1) - (ultimaPartida(a) ?? -1) || b.id - a.id);
  const lista = ordem.slice(0, NO_INICIO);
  const fora = destaque && ordem.slice(NO_INICIO).find((j) => j.id === destaque.id);
  return fora ? [...lista.slice(0, -1), fora] : lista;
}
