import type { Game } from "./api";
import { ultimaPartida } from "./ordem";

/** Quantos jogos cabem no Início. Os demais ficam na Biblioteca. */
const NO_INICIO = 12;

/** Jogos do Início: os últimos jogados. O destaque entra na lista mesmo se for antigo. */
export function jogosDoInicio(jogos: Game[], destaque: Game | null): Game[] {
  const ordem = [...jogos].sort((a, b) => (ultimaPartida(b) ?? -1) - (ultimaPartida(a) ?? -1) || b.id - a.id);
  const lista = ordem.slice(0, NO_INICIO);
  const fora = destaque && ordem.slice(NO_INICIO).find((j) => j.id === destaque.id);
  return fora ? [...lista.slice(0, -1), fora] : lista;
}
