import type { Game, Loja } from "./api";

export const NOME_LOJA: Record<Loja["nome"], string> = { steam: "Steam", epic: "Epic Games" };

/** A loja sincroniza o save deste jogo; o app só guarda versões. */
export function nuvemDaLoja(j: Pick<Game, "loja">): boolean {
  return j.loja?.nuvem === "loja";
}

/** Explica cada opção de quem cuida do save, com o nome da loja do jogo. */
export function opcoesDeNuvem(loja: Loja["nome"]): { valor: Loja["nuvem"]; titulo: string; detalhe: string }[] {
  const nome = NOME_LOJA[loja];
  return [
    { valor: "loja", titulo: `Nuvem da ${nome}`, detalhe: `A ${nome} sincroniza o save. O app só guarda uma cópia quando você fecha o jogo e nunca troca o save ao abrir.` },
    { valor: "app", titulo: "Sync Game Save", detalhe: `O app envia e recebe o save pela pasta de sincronização. Use só se a nuvem da ${nome} estiver desligada para este jogo; com as duas ligadas, uma pode desfazer a outra.` },
  ];
}
