import type { Game, ResultadoPrimeiroBackup } from "./api";
import { haQuanto } from "./format";
import { NOME_LOJA, nuvemDaLoja } from "./lojas";

export type EstadoCard = "sincronizando" | "jogando" | "salvando" | "ocupado" | undefined;
export type Tom = "ok" | "info" | "warn" | "danger" | "dim";
export type InfoSync = { tom: Tom; icone: string; rotulo: string; detalhe: string };

const andamento: Record<string, string> = {
  sincronizando: "Sincronizando…",
  jogando: "Jogando",
  salvando: "Enviando o save…",
  ocupado: "Aguarde…",
};

/** O jogo foi jogado depois do último envio: o progresso mais novo só existe neste PC. */
export function naoEnviado(j: Game): boolean {
  return j.save_paths.length > 0 && j.last_sync_at !== null && j.last_played_at !== null && j.last_played_at > j.last_sync_at;
}

/** Sem pasta de save, nunca sincronizado ou com o último save fora da nuvem. */
export function precisaDeAtencao(j: Game): boolean {
  // A loja cuida do save: só falta algo se a cópia da última partida não foi guardada.
  if (nuvemDaLoja(j)) return naoEnviado(j);
  return j.save_paths.length === 0 || j.last_sync_at === null || naoEnviado(j);
}

/** Estado do save do jogo, em texto curto e em detalhe. */
export function infoSync(j: Game, st?: EstadoCard): InfoSync {
  if (st) return { tom: "info", icone: "cloudSync", rotulo: andamento[st], detalhe: "Não feche o app enquanto isso acontece." };
  if (j.loja && nuvemDaLoja(j) && !naoEnviado(j)) {
    const nome = NOME_LOJA[j.loja.nome];
    const copia = j.save_paths.length === 0 ? "O app não conhece a pasta do save e não guarda cópias." : j.last_sync_at === null ? "O app guarda uma cópia quando você fechar o jogo." : `Última cópia do app: ${haQuanto(j.last_sync_at)}.`;
    return { tom: "ok", icone: "cloudCheck", rotulo: `Nuvem da ${nome}`, detalhe: `A ${nome} sincroniza o save. ${copia}` };
  }
  if (j.save_paths.length === 0)
    return { tom: "dim", icone: "cloudOff", rotulo: "Sem sincronização", detalhe: "O jogo abre, mas o app não sabe onde fica o save." };
  if (j.last_sync_at === null)
    return { tom: "warn", icone: "cloudSync", rotulo: "Ainda não sincronizado", detalhe: "O save vai para a nuvem quando você fechar o jogo." };
  if (naoEnviado(j))
    return { tom: "warn", icone: "cloudUp", rotulo: "Save não enviado", detalhe: `Você jogou ${haQuanto(j.last_played_at)}, e esse progresso só existe neste PC.` };
  return { tom: "ok", icone: "cloudCheck", rotulo: "Sincronizado", detalhe: `Última versão salva na nuvem ${haQuanto(j.last_sync_at)}.` };
}

const RESULTADO_ENVIO: Record<string, string> = {
  created: "Save enviado.",
  already_synced: "Já estava em dia.",
  nothing_to_backup: "Sem arquivos de save neste PC.",
  needs_decision: "A pasta de sincronização tem outra versão. Abra o jogo para escolher qual manter.",
  store_decides: "A pasta de sincronização tem uma cópia de outro PC. A loja traz esse progresso quando você abrir o jogo.",
  in_use: "Jogo aberto ou sincronizando. Tente depois que fechar.",
};

export function textoDoEnvio(r: ResultadoPrimeiroBackup): string {
  return r.kind === "locked" ? `${r.pc} está jogando agora. Tente depois que fechar.` : RESULTADO_ENVIO[r.kind];
}
