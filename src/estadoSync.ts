import type { Game, ResultadoPrimeiroBackup } from "./api";
import { haQuanto } from "./format";
import { NOME_LOJA, nuvemDaLoja } from "./lojas";

export type EstadoCard = "sincronizando" | "abrindo" | "loja_espera" | "loja_demora" | "jogando" | "conferindo" | "salvando" | "ocupado" | undefined;
export type Tom = "ok" | "info" | "warn" | "danger" | "dim";
export type InfoSync = { tom: Tom; icone: string; rotulo: string; detalhe: string };

const andamento: Record<string, string> = {
  sincronizando: "Sincronizando…",
  jogando: "Jogando",
  conferindo: "Conferindo o save…",
  salvando: "Enviando o save…",
  ocupado: "Aguarde…",
};

/** O jogo foi pedido à loja e ainda não apareceu. */
export function esperandoLoja(st?: EstadoCard): boolean {
  return st === "abrindo" || st === "loja_espera" || st === "loja_demora";
}

function infoEspera(loja: string, st: EstadoCard): InfoSync {
  if (st === "loja_espera") return { tom: "warn", icone: "alert", rotulo: `A ${loja} precisa da sua resposta`, detalhe: "O jogo só abre depois que você responder." };
  if (st === "loja_demora") return { tom: "warn", icone: "alert", rotulo: "O jogo está demorando para abrir", detalhe: `Veja se a ${loja} está atualizando o jogo, pedindo login ou mostrando um aviso.` };
  return { tom: "info", icone: "gamepad", rotulo: `Abrindo pela ${loja}…`, detalhe: "Esperando o jogo aparecer." };
}

/** O que aconteceu com o save de uma partida que o app não viu terminar. */
export function saveDaPartidaInterrompida(j?: Pick<Game, "loja" | "save">): string {
  const estado = j?.save?.estado;
  if (j?.loja && nuvemDaLoja(j) && estado !== "em_dia" && estado !== "enviar") return `A ${NOME_LOJA[j.loja.nome]} cuida do save deste jogo.`;
  switch (estado) {
    case "em_dia":
      return "O save já está guardado na pasta de sincronização.";
    case "enviar":
      return "O save ainda está só neste PC. O app costuma enviá-lo sozinho em alguns minutos.";
    case "conflito":
      return "Este PC e a pasta de sincronização têm saves diferentes. Abra o jogo aqui no app para escolher qual manter.";
    default:
      return "O app não conseguiu confirmar o save. Confira as versões antes de jogar.";
  }
}

/** O progresso mais novo só existe neste PC. Sem a comparação real, vale a data da última partida. */
export function naoEnviado(j: Game): boolean {
  if (j.save_paths.length > 0 && j.last_sync_at !== null && j.save && j.save.estado !== "indisponivel") return j.save.estado === "enviar";
  return j.save_paths.length > 0 && j.last_sync_at !== null && j.last_played_at !== null && j.last_played_at > j.last_sync_at;
}

/** Este PC e a pasta têm progressos diferentes. Nos jogos sincronizados pela loja, quem resolve é ela. */
export function emConflito(j: Game): boolean {
  return j.save?.estado === "conflito" && !nuvemDaLoja(j);
}

/** Sem pasta de save, nunca sincronizado ou com o último save fora da nuvem. */
export function precisaDeAtencao(j: Game): boolean {
  // A loja cuida do save: só falta algo se a cópia da última partida não foi guardada.
  if (nuvemDaLoja(j)) return naoEnviado(j);
  return j.save_paths.length === 0 || j.last_sync_at === null || naoEnviado(j) || emConflito(j);
}

/** Estado do save do jogo, em texto curto e em detalhe. */
export function infoSync(j: Game, st?: EstadoCard): InfoSync {
  if (j.loja && esperandoLoja(st)) return infoEspera(NOME_LOJA[j.loja.nome], st);
  if (st) return { tom: "info", icone: st === "jogando" ? "gamepad" : "cloudSync", rotulo: andamento[st], detalhe: st === "jogando" ? "O save é enviado quando você fechar o jogo. Deixe o app aberto." : "Não feche o app enquanto isso acontece." };
  if (j.loja && nuvemDaLoja(j) && !naoEnviado(j)) {
    const nome = NOME_LOJA[j.loja.nome];
    const copia = j.save_paths.length === 0 ? "O app não conhece a pasta do save e não guarda cópias." : j.last_sync_at === null ? "O app guarda uma cópia quando você fechar o jogo." : `Última cópia do app: ${haQuanto(j.last_sync_at)}.`;
    return { tom: "ok", icone: "cloudCheck", rotulo: `Nuvem da ${nome}`, detalhe: `A ${nome} sincroniza o save. ${copia}` };
  }
  if (j.save_paths.length === 0)
    return { tom: "dim", icone: "cloudOff", rotulo: "Sem sincronização", detalhe: "O jogo abre, mas o app não sabe onde fica o save." };
  const pc = j.save?.pc || "Outro PC";
  if (emConflito(j)) return { tom: "warn", icone: "alert", rotulo: "Dois saves diferentes", detalhe: "Este PC e a pasta de sincronização têm progressos diferentes." };
  if (j.save?.estado === "receber")
    return { tom: "info", icone: "cloudDown", rotulo: "Save mais novo na pasta", detalhe: `${pc} enviou um save mais novo. Ele entra quando você abrir o jogo.` };
  if (j.save?.estado === "sem_save")
    return { tom: "info", icone: "cloudDown", rotulo: "Sem save neste PC", detalhe: "Há uma versão guardada. O app oferece restaurar quando você abrir o jogo." };
  if (j.last_sync_at === null)
    return { tom: "warn", icone: "cloudSync", rotulo: "Ainda não sincronizado", detalhe: "O save vai para a nuvem quando você fechar o jogo." };
  if (naoEnviado(j) && (j.last_played_at === null || j.last_played_at <= j.last_sync_at))
    return { tom: "warn", icone: "cloudUp", rotulo: "Save não enviado", detalhe: "O save mudou neste PC depois do último envio." };
  if (naoEnviado(j))
    return { tom: "warn", icone: "cloudUp", rotulo: "Save não enviado", detalhe: `Você jogou ${haQuanto(j.last_played_at)}, e esse progresso só existe neste PC.` };
  if (j.save?.estado === "indisponivel")
    return { tom: "dim", icone: "cloudOff", rotulo: "Não foi possível conferir", detalhe: `Último envio ${haQuanto(j.last_sync_at)}. Confira se a pasta de sincronização está disponível.` };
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
