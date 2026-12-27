import type { VersaoSave } from "./api";

const PONTOS = 5;

/** Versões que cabem na linha do tempo: a mais nova, até duas guardadas pela pessoa e as mais recentes, em ordem. */
export function pontosDaLinha(lista: VersaoSave[], total = PONTOS): VersaoSave[] {
  const escolhidas = new Set<VersaoSave>(lista.slice(0, 1));
  for (const v of lista.filter((v) => v.guardada).slice(0, 2)) escolhidas.add(v);
  for (const v of lista) if (escolhidas.size < total) escolhidas.add(v);
  return lista.filter((v) => escolhidas.has(v));
}
