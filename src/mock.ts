// Dados simulados para rodar a interface no navegador (testes E2E e capturas de tela).
// Cenário pela URL: ?cenario=primeiro-uso | vazio | jogos (padrão) | pendente | conflito | save-sumiu | lojas | perfil-problema | avisos | loja-espera | sem-vinculo
import type { Conquista, Conquistas, ConquistasHub, Game, ResumoConquistas, Estado, EstadoSave, JogoDaLoja, JogosDasLojas, Loja, MarcoHub, Reconhecimento, Tema, VersaoSave } from "./api";

const cenario = new URLSearchParams(location.search).get("cenario") ?? "jogos";
let cancelarEspera: (() => void) | undefined;
let terminarJogo: (() => void) | undefined;
let backupLiberado = false;

const STEAM: Record<string, number> = { "Rogue Legacy": 241600, "Hollow Knight": 367520, Celeste: 504230, Hades: 1145360, "Animal Well": 813230, "Sea of Stars": 1244090, "Hyper Light Drifter": 257850, "Death's Door": 894020, "Dead Cells": 588650 };

const jogo = (id: number, name: string, extra: Partial<Game> = {}): Game => ({
  id,
  name,
  exe: `C:/Games/${name}/${name}.exe`,
  install_dir: `C:/Games/${name}`,
  catalog_id: null,
  save_paths: ["<winDocuments>/SavedGames/" + name],
  base_digest: "abc",
  last_sync_at: Math.floor(Date.now() / 1000) - 3600,
  playtime_secs: 7200,
  last_played_at: Math.floor(Date.now() / 1000) - 3600,
  ...extra,
});

let estado: Estado = {
  pasta_sync: cenario === "primeiro-uso" ? null : "D:/OneDrive/Saves",
  nome_pc: "PC-SALA",
  catalogo_pronto: true,
  operacoes_interrompidas: [],
  steam_configurada: false,
  steam_id: "76561198000000000",
  steamgriddb_configurada: false,
  manter_versoes: 0,
  iniciar_com_sistema: false,
  tela_cheia: false,
  abrir_em_tela_cheia: false,
  perfil: {
    pcs: ["PC-SALA", "PC-QUARTO"],
    problema: cenario === "perfil-problema" ? "Ainda não consegui ler os dados de outro PC. O serviço de nuvem pode estar baixando o arquivo; o app tenta de novo a cada minuto." : "",
  },
  partidas_interrompidas: cenario === "avisos" || cenario === "partida-interrompida" ? [{ id: 1, nome: "Rogue Legacy", quando: Math.floor(Date.now() / 1000) - 7200 }] : [],
  alerta_nuvem: cenario === "avisos" ? "O OneDrive não está aberto neste PC. Os saves ficam guardados aqui, mas não chegam aos outros PCs. Abra o OneDrive para voltar a enviar." : "",
};

const temas: Tema[] = [
  { id: "escuro", name: "Escuro (padrão)", author: "Sync Game Save", version: "0.1.0", builtin: true, tokens: {} },
  {
    id: "claro",
    name: "Claro",
    author: "Sync Game Save",
    version: "0.1.0",
    builtin: true,
    tokens: {
      "--sgs-bg": "#f5f3fc",
      "--sgs-bg-rgb": "245 243 252",
      "--sgs-surface": "rgb(255 255 255 / 0.72)",
      "--sgs-surface-strong": "rgb(255 255 255 / 0.92)",
      "--sgs-surface-solid": "#ffffff",
      "--sgs-surface-hover": "rgb(16 22 37 / 0.06)",
      "--sgs-border": "rgb(16 22 37 / 0.14)",
      "--sgs-border-strong": "rgb(16 22 37 / 0.32)",
      "--sgs-text": "#101625",
      "--sgs-text-dim": "rgb(16 22 37 / 0.72)",
      "--sgs-text-faint": "rgb(16 22 37 / 0.55)",
      "--sgs-marca-a": "#0a9c93",
      "--sgs-marca-b": "#6540ed",
      "--sgs-accent-default": "#6540ed",
      "--sgs-ok": "#0f8a60",
      "--sgs-info": "#1d6fe0",
      "--sgs-warn": "#9a6500",
      "--sgs-danger": "#c62d45",
      "--sgs-tier-common": "#5b6b82",
      "--sgs-tier-uncommon": "#0f8a60",
      "--sgs-tier-rare": "#1d6fe0",
      "--sgs-tier-ultra": "#9a6500",
      "--sgs-focus-ring": "0 0 0 0.1875rem #6540ed, 0 0.75rem 2.5rem rgb(16 22 37 / 0.2)",
      "--sgs-capa-bg": "linear-gradient(135deg, #e4def8, #f1eefb)",
      "--sgs-color-scheme": "light",
    },
  },
];
const CHAVE_TEMA = "sgs.mock.tema";
const temaGuardado = localStorage.getItem(CHAVE_TEMA);
let temaAtual = temas.some((t) => t.id === temaGuardado) ? (temaGuardado as string) : "escuro";

const conquista = (extra: Partial<Conquista> & Pick<Conquista, "id" | "name">): Conquista => ({
  description: "",
  icon: "",
  icon_gray: "",
  hidden: false,
  unlocked: false,
  unlock_time: null,
  percent: null,
  tier: null,
  ...extra,
});

/** Conquistas de exemplo do cenário "preview": quantas foram desbloqueadas e o total de cada jogo. */
const PLACAR: Record<string, [number, number]> = { "Animal Well": [12, 28], Hades: [31, 49], "Hollow Knight": [63, 63], "Dead Cells": [40, 119], Celeste: [23, 32], "Hyper Light Drifter": [1, 24], "Rogue Legacy": [0, 29] };
const EXEMPLOS: [string, string, number][] = [
  ["Sem voltar atrás", "Termine uma fase sem usar atalhos.", 34.2],
  ["Colecionador de segredos", "Encontre todas as salas escondidas da primeira região.", 8.4],
  ["Última luz", "Vença o chefe final com um ponto de vida.", 2.1],
  ["Primeiros passos", "Conclua o tutorial.", 92.7],
  ["Mestre das relíquias perdidas do reino submerso e de todas as torres", "Reúna todas as relíquias.", 4.6],
  ["Mãos firmes", "Desvie de dez ataques seguidos.", 47],
];
const nivel = (p: number) => (p > 50 ? "Common" : p >= 20 ? "Uncommon" : p >= 5 ? "Rare" : "UltraRare");
const conquistasDeExemplo = (id: number, [feitas, total]: [number, number]): Conquista[] =>
  Array.from({ length: total }, (_, i) => {
    const [name, description, percent] = EXEMPLOS[(i + id) % EXEMPLOS.length];
    return conquista({ id: `EX_${i}`, name, description, percent, tier: nivel(percent), unlocked: i < feitas, unlock_time: i < feitas ? agoraUnix() - (i * 9 + id) * 7300 : null });
  });

const consultadas = new Set<number>();
const resumosConquistas = (): ResumoConquistas[] =>
  jogos.filter((j) => consultadas.has(j.id)).map((j) => {
    const { set, summary, fetched_at } = conquistasDoJogo(j);
    const recentes = set.achievements.filter((a) => a.unlocked).sort((a, b) => (b.unlock_time ?? 0) - (a.unlock_time ?? 0)).slice(0, 6);
    return { id: j.id, unlocked: summary.unlocked, total: summary.total, progress_known: set.progress_known, fetched_at, recentes, proxima: set.achievements.filter((a) => !a.unlocked && !a.hidden).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0] ?? null };
  });

const conquistasDoJogo = (j?: Game): Conquistas => {
  const placar = cenario === "preview" && j ? PLACAR[j.name] : undefined;
  const achievements: Conquista[] = placar && j ? conquistasDeExemplo(j.id, placar) : [
    conquista({
      id: "ACH_ROGUE_1",
      name: "Primeira morte",
      description: "Morra pela primeira vez na mansão.",
      unlocked: true,
      unlock_time: Math.floor(Date.now() / 1000) - 86400 * 3,
      percent: 91.5,
      tier: "Common",
    }),
    conquista({
      id: "ACH_ROGUE_2",
      name: "Herdeiro persistente",
      description: "Chegue ao segundo chefe sem usar o elevador.",
      unlocked: true,
      unlock_time: Math.floor(Date.now() / 1000) - 7200,
      percent: 12.25,
      tier: "Rare",
    }),
    conquista({
      id: "ACH_ROGUE_3",
      name: "Segredo da família",
      description: "Encontre o diário escondido na biblioteca.",
      hidden: true,
      percent: 0.8,
      tier: "UltraRare",
    }),
  ];
  const unlocked = achievements.filter((a) => a.unlocked).length;
  return {
    set: { achievements, progress_known: true },
    summary: {
      unlocked,
      total: achievements.length,
      percent: Math.floor((unlocked * 100) / achievements.length),
      complete: unlocked === achievements.length,
      by_tier: { Comum: 1, Rara: 1 },
    },
    from_cache: false,
    fetched_at: Math.floor(Date.now() / 1000),
    notice: null,
  };
};

const conquistasHub = (): ConquistasHub => {
  const horas = Math.floor(jogos.reduce((s, j) => s + j.playtime_secs, 0) / 3600);
  const sequencia = 12;
  const melhor = 18;
  const completos = 1;
  const marcos: Array<[string, string, string, MarcoHub["nivel"], number, string, number]> = [
    ["primeira-hora", "Primeira hora", "Jogue por 1 hora no total.", "bronze", 1, "h", horas],
    ["dez-horas", "Dez horas de jogo", "Jogue por 10 horas no total.", "prata", 10, "h", horas],
    ["cinquenta-horas", "Cinquenta horas", "Jogue por 50 horas no total.", "ouro", 50, "h", horas],
    ["duzentas-horas", "Duzentas horas", "Jogue por 200 horas no total.", "ouro", 200, "h", horas],
    ["primeiro-jogo", "Primeiro jogo", "Adicione 1 jogo à biblioteca.", "bronze", 1, "jogo", jogos.length],
    ["cinco-jogos", "Coleção começando", "Adicione 5 jogos à biblioteca.", "prata", 5, "jogos", jogos.length],
    ["vinte-jogos", "Biblioteca cheia", "Adicione 20 jogos à biblioteca.", "ouro", 20, "jogos", jogos.length],
    ["sequencia-5", "Ritmo constante", "Conclua 5 sincronizações seguidas sem erro.", "bronze", 5, "syncs", sequencia],
    ["sequencia-25", "Tudo em dia", "Conclua 25 sincronizações seguidas sem erro.", "prata", 25, "syncs", sequencia],
    ["sequencia-100", "Sem falhar", "Conclua 100 sincronizações seguidas sem erro.", "ouro", 100, "syncs", sequencia],
    ["primeiro-completo", "Jogo completo", "Desbloqueie todas as conquistas da Steam de um jogo.", "prata", 1, "jogo", completos],
    ["cinco-completos", "Caçador de conquistas", "Complete as conquistas da Steam de 5 jogos.", "ouro", 5, "jogos", completos],
  ];
  const conquistas: MarcoHub[] = marcos
    .map(([id, nome, descricao, nivel, alvo, unidade, bruto]) => ({
      id,
      nome,
      descricao,
      nivel,
      progresso: Math.min(bruto, alvo),
      alvo,
      unidade,
      desbloqueada: bruto >= alvo,
    }))
    .sort((a, b) => Number(b.desbloqueada) - Number(a.desbloqueada) || a.alvo - b.alvo);
  return {
    conquistas,
    desbloqueadas: conquistas.filter((c) => c.desbloqueada).length,
    total: conquistas.length,
    horas,
    jogos: jogos.length,
    sequencia_atual: sequencia,
    melhor_sequencia: melhor,
    jogos_completos: completos,
  };
};

const agora0 = Math.floor(Date.now() / 1000);
let jogos: Game[] =
  cenario === "vazio" || cenario === "primeiro-uso"
    ? []
    : cenario === "preview"
      ? [
          jogo(1, "Rogue Legacy", { playtime_secs: 41000, last_played_at: agora0 - 7 * 86400, loja: { nome: "epic", id: "rogue", nuvem: "app" } }),
          jogo(2, "Hollow Knight", { playtime_secs: 93000, last_played_at: agora0 - 2 * 86400, loja: { nome: "steam", id: "367520", nuvem: "loja" } }),
          jogo(3, "Celeste", { playtime_secs: 25200, last_sync_at: Math.floor(Date.now() / 1000) - 86400, last_played_at: Math.floor(Date.now() / 1000) - 86400 }),
          jogo(4, "Hades", { playtime_secs: 61200, loja: { nome: "steam", id: "1145360", nuvem: "loja" } }),
          jogo(5, "Animal Well", { playtime_secs: 78700, last_sync_at: Math.floor(Date.now() / 1000) - 590, last_played_at: Math.floor(Date.now() / 1000) - 600, loja: { nome: "steam", id: "813230", nuvem: "loja" } }),
          // Sea of Stars foi adicionado e nunca aberto pelo app: fica sem sync
          // e nunca jogado, para exercitar os filtros da biblioteca.
          jogo(6, "Sea of Stars", { playtime_secs: 0, last_sync_at: null, last_played_at: null, loja: { nome: "epic", id: "sea", nuvem: "app" } }),
          jogo(7, "Hyper Light Drifter", { playtime_secs: 32400, last_played_at: agora0 - 5 * 86400 }),
          jogo(8, "Death's Door", { playtime_secs: 39600, last_played_at: agora0 - 9 * 86400, loja: { nome: "epic", id: "death", nuvem: "loja" } }),
          jogo(9, "Dead Cells", { playtime_secs: 126000, last_played_at: agora0 - 12 * 86400, loja: { nome: "steam", id: "588650", nuvem: "loja" } }),
          jogo(10, "Diário de um Jogo Independente com Nome Bem Longo", { playtime_secs: 5400, last_played_at: agora0 - 20 * 86400 }),
        ]
      : [
        // No cenário "pendente", o jogo fechou sem enviar o save.
        jogo(1, "Rogue Legacy", { playtime_secs: 41000, ...(cenario === "pendente" && { last_played_at: Math.floor(Date.now() / 1000) - 600 }) }),
        jogo(2, "Hollow Knight: Edição Especial com um Nome Muito Longo para Testar a Quebra de Linha"),
        jogo(3, "Celeste", { last_sync_at: null, last_played_at: null, playtime_secs: 0 }),
        jogo(4, "SupercalifragilisticexpialidocioustextWithoutSpacesAtAllJustToBreakTheLayout", { playtime_secs: 59 }),
      ];

if (cenario === "lojas" || cenario === "plataformas" || cenario === "loja-espera") jogos = [...jogos, jogo(5, "Hades", { loja: { nome: "steam", id: "1145360", nuvem: "loja" } })];
if (cenario === "plataformas") jogos = [...jogos, jogo(6, "Control", { loja: { nome: "epic", id: "control", nuvem: "app" } })];

const daLoja = (nome: Loja["nome"], id: string, name: string, nuvem: JogoDaLoja["nuvem"], extra: Partial<JogoDaLoja> & { saves?: string[]; semCatalogo?: boolean } = {}): JogoDaLoja => {
  const { saves = [], semCatalogo, ...resto } = extra;
  return {
    loja: { nome, id, nuvem: nuvem === "nao" ? "app" : "loja", ...(nome === "epic" && { lancamento: `ns:item:${id}` }) },
    pasta: `D:/Jogos/${name}`,
    nuvem,
    reconhecimento: { name, catalog_id: semCatalogo ? null : Number(id) || 1, confidence: semCatalogo ? "None" : "High", exe: `D:/Jogos/${name}/jogo.exe`, save_candidates: saves.map((logical) => ({ logical, resolved: logical, exists: true, files: 4, bytes: 48128, selected: true })), alternatives: [] },
    ja_na_biblioteca: null,
    vinculado: false,
    ...resto,
  };
};

const jogosDasLojas = (): JogosDasLojas => {
  if (cenario === "sem-lojas") return { lojas: [{ loja: "steam", encontrada: false, erro: null }, { loja: "epic", encontrada: false, erro: null }], jogos: [], catalogo: true };
  const lista = [
    ...(cenario === "sem-vinculo" ? [daLoja("steam", "241600", "Rogue Legacy", "sim")] : []),
    daLoja("steam", "813230", "Animal Well", "sim", { saves: ["<home>/AppData/LocalLow/Billy Basso/Animal Well"] }),
    daLoja("steam", "365670", "Blender", "desconhecida", { semCatalogo: true }),
    daLoja("steam", "504230", "Celeste", "sim"),
    daLoja("steam", "916730", "Gato Roboto", "nao"),
    daLoja("epic", "Quail", "Sea of Stars", "nao", { saves: ["<winDocuments>/Sabotage/SeaOfStars"] }),
    daLoja("epic", "Longo", "Um Jogo com um Título Longo Demais: Edição Definitiva de Colecionador do Décimo Aniversário", "sim", { saves: ["<winLocalAppData>/UmaPastaComNomeMuitoLongoSemEspacosParaTestarAQuebraDeLinha/Saved/SaveGames"] }),
  ];
  return {
    lojas: [{ loja: "steam", encontrada: true, erro: null }, { loja: "epic", encontrada: true, erro: null }],
    catalogo: true,
    // Celeste já está na biblioteca simulada, adicionado à mão.
    jogos: lista.map((l) => {
      const g = jogos.find((j) => j.name === l.reconhecimento.name);
      return { ...l, ja_na_biblioteca: g?.id ?? null, vinculado: !!g?.loja };
    }),
  };
};

/** Como no app: jogar atualiza a data do jogo; enviar o save, a do último sync. */
function marcar(id: unknown, campos: Partial<Game>): void {
  jogos = jogos.map((j) => (j.id === id ? { ...j, ...campos } : j));
}
const agoraUnix = () => Math.floor(Date.now() / 1000);

/** Estado real de cada save. Os cenários `conflito-fora` e `outro-pc-novo` simulam o que muda fora do app. */
let conflitoFora = cenario === "conflito-fora" || cenario === "conflito-ao-fechar";
const estadosDosSaves = (): EstadoSave[] =>
  jogos.filter((j) => j.save_paths.length > 0).map((j) => {
    const pendente = j.last_sync_at === null || (j.last_played_at !== null && j.last_played_at > j.last_sync_at);
    const estado = j.id === 1 && conflitoFora && (cenario === "conflito-fora" || pendente) ? "conflito" : j.id === 1 && cenario === "outro-pc-novo" ? "receber" : pendente ? "enviar" : "em_dia";
    return { id: j.id, estado, pc: "PC-QUARTO" };
  });
const ladosDoConflito = () => ({ local: { updated_at: agoraUnix() - 1800, files: 4, bytes: 421888 }, cloud: { updated_at: agoraUnix() - 7200, files: 3, bytes: 398336, device: "PC-QUARTO" } });

const versoes: VersaoSave[] = [
  { id: "1793920203_PC-SALA", arquivos: 4, bytes: 421888, nome: "", guardada: false, tempo_secs: 40980, igual_local: true },
  { id: "1793919686_PC-SALA", arquivos: 4, bytes: 419430, nome: "Antes do chefe final, com todos os itens da torre", guardada: true, tempo_secs: 39600, igual_local: false },
  { id: "1793900000_PC-QUARTO", arquivos: 3, bytes: 398336, nome: "", guardada: false, tempo_secs: null, igual_local: false },
  // Muitas versões, para a lista em partes.
  ...Array.from({ length: 34 }, (_, i): VersaoSave => ({ id: `${1793800000 - i * 86400}_PC-SALA`, arquivos: 3, bytes: 390000 - i * 2048, nome: "", guardada: false, tempo_secs: 36000 - i * 900, igual_local: false })),
];

const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export async function mock<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  await espera();
  const r = (v: unknown) => v as T;
  switch (cmd) {
    case "sobre":
      return r({ nome: "Sync Game Save", versao: "2.10.1", build: "local (teste)" });
    case "estado":
      return r(estado);
    case "verificar_pasta_sync":
    case "definir_pasta_sync": {
      const pasta = String(args.pasta);
      if (pasta.includes("invalida")) throw "Esta pasta não existe.";
      if (cmd === "definir_pasta_sync") estado = { ...estado, pasta_sync: pasta };
      return r({ exists: true, writable: true, has_data: pasta.includes("outro-pc"), games: pasta.includes("outro-pc") ? ["Celeste", "Hades"] : [], message: null });
    }
    case "definir_nome_pc":
      estado = { ...estado, nome_pc: String(args.nome) };
      return r(undefined);
    case "atualizar_catalogo":
      estado = { ...estado, catalogo_pronto: true };
      return r(45612);
    case "reconhecer_pasta": {
      const rec: Reconhecimento = {
        name: "Rogue Legacy",
        catalog_id: 13676,
        confidence: "High",
        exe: String(args.pasta) + "/RogueLegacy.exe",
        save_candidates: [
          { logical: "<winDocuments>/SavedGames/RogueLegacy", resolved: "C:/Users/voce/Documents/SavedGames/RogueLegacy", exists: true, files: 10, bytes: 15360, selected: true },
          { logical: "<winAppData>/Rogue Legacy", resolved: "C:/Users/voce/AppData/Roaming/Rogue Legacy", exists: false, files: 0, bytes: 0, selected: false },
        ],
        has_registry: cenario === "registro",
        alternatives: [],
      };
      return r(rec);
    }
    case "varrer_pasta": {
      const rec: Reconhecimento = { name: "Jogo encontrado", catalog_id: 12, confidence: "High", exe: "C:/Games/Encontrado/game.exe", save_candidates: [{ logical: "<winDocuments>/Save", resolved: "C:/Save", exists: true, files: 3, bytes: 4096, selected: true }], alternatives: [{ id: 13, name: "Outro candidato" }] };
      return r({ recognized: [["C:/Games/Encontrado", rec]], needs_confirmation: [], unknown: [["C:/Games/Outro", { ...rec, name: "Outro jogo", catalog_id: null, confidence: "None", save_candidates: [], alternatives: [] }]], errors: [["C:/Games/Protegido", "Acesso negado"]] });
    }
    case "escolher_candidato_catalogo":
      return r({ name: args.id === 13 ? "Outro candidato" : "Jogo encontrado", catalog_id: args.id, confidence: "High", exe: "C:/Games/Encontrado/game.exe", save_candidates: [{ logical: "<base>/Saves", resolved: "C:/Games/Encontrado/Saves", exists: true, files: 1, bytes: 1024, selected: true }], alternatives: [] });
    case "converter_caminho":
    case "converter_caminho_com_base":
      return r(String(args.caminho));
    case "descobrir_save":
      if (cenario === "descoberta-enrolada") {
        // Uma descoberta de verdade só termina quando o usuário fecha o jogo.
        await new Promise<void>(() => {});
      }
      return r(0);
    case "candidatos_save": {
      if (cenario === "sem-descoberta") return r([]);
      return r([
        { logical: "<winDocuments>/SavedGames/RogueLegacy", resolved: "C:/Users/voce/Documents/SavedGames/RogueLegacy", added: 3, removed: 0, bytes: 2048 },
        { logical: "<winAppData>/Rogue Legacy/Saves", resolved: "C:/Users/voce/AppData/Roaming/Rogue Legacy/Saves", added: 1, removed: 0, bytes: 128 },
      ]);
    }
    case "listar_jogos":
      return r(jogos);
    case "avisos":
      return r([{ quando: Math.floor(Date.now() / 1000) - 300, texto: "O save deste PC e o da pasta de sincronização mudaram. Abra o app para escolher qual manter." }]);
    case "voltar_ao_jogo":
      return r(args.id !== 2);
    case "definir_manter_versoes":
      estado = { ...estado, manter_versoes: Number(args.quantidade) };
      return r(undefined);
    case "definir_iniciar_com_sistema":
      estado = { ...estado, iniciar_com_sistema: Boolean(args.ligar) };
      return r(undefined);
    case "definir_tela_cheia":
      estado = { ...estado, tela_cheia: Boolean(args.ligar) };
      window.dispatchEvent(new CustomEvent("sgs:tela-cheia", { detail: estado.tela_cheia }));
      return r(undefined);
    case "definir_abrir_em_tela_cheia":
      estado = { ...estado, abrir_em_tela_cheia: Boolean(args.ligar) };
      return r(undefined);
    case "na_bandeja":
      return r(false);
    case "estados_dos_saves":
      return r(estadosDosSaves());
    case "lados_do_conflito":
      return r(ladosDoConflito());
    case "resolver_conflito":
      conflitoFora = false;
      marcar(args.id, { last_sync_at: agoraUnix() });
      return r(undefined);
    case "abrir_backups":
    case "abrir_pasta_de_logs":
    case "sair_app":
      return r(undefined);
    case "jogos_das_lojas":
      return r(jogosDasLojas());
    case "vincular_loja":
      marcar(args.id, { loja: args.loja as Loja });
      return r(undefined);
    case "lojas_sem_vinculo":
      return r(cenario === "sem-vinculo" ? jogos.filter((j) => j.id === 1 && !j.loja).map((j) => ({ id: j.id, loja: "steam", id_na_loja: "241600" })) : []);
    case "mostrar_loja":
      (window as { __lojaVista?: boolean }).__lojaVista = true;
      return r(undefined);
    case "cancelar_espera":
      cancelarEspera?.();
      return r(true);
    case "dispensar_partidas":
      estado = { ...estado, partidas_interrompidas: [] };
      return r(undefined);
    case "primeiro_backup": {
      await espera(200);
      const g = jogos.find((j) => j.id === args.id);
      if (cenario === "backup-ocupado" && !backupLiberado) { backupLiberado = true; return r({ kind: "locked", pc: "PC-QUARTO" }); }
      return r(g?.name === "Outro jogo" ? { kind: "needs_decision" } : (marcar(args.id, { last_sync_at: agoraUnix() }), { kind: "created" }));
    }
    case "adicionar_jogo": {
      const g = args.jogo as Game;
      if (jogos.some((j) => j.name.toLowerCase() === g.name.toLowerCase())) throw "Já existe um jogo com este nome.";
      const id = Math.max(0, ...jogos.map((j) => j.id)) + 1;
      jogos = [...jogos, jogo(id, g.name, { ...g, last_sync_at: null, last_played_at: null, playtime_secs: 0, base_digest: null })];
      return r(id);
    }
    case "editar_jogo": {
      const novo = args.jogo as Pick<Game, "name" | "exe" | "install_dir" | "catalog_id" | "save_paths" | "loja">;
      if (jogos.some((j) => j.id !== args.id && j.name.toLowerCase() === novo.name.toLowerCase())) throw "Já existe um jogo com este nome.";
      jogos = jogos.map((j) => j.id === args.id ? { ...j, ...novo } : j);
      return r(undefined);
    }
    case "remover_jogo":
      jogos = jogos.filter((j) => j.id !== args.id);
      return r(undefined);
    case "parar_jogo":
      return r(true);
    case "forcar_parada_jogo":
      terminarJogo?.();
      terminarJogo = undefined;
      return r(true);
    case "jogar": {
      const o = (args.opcoes ?? {}) as { conflito?: string; forcar?: boolean; sem_sincronizar?: boolean };
      if (o.sem_sincronizar) {
        await espera(300);
        marcar(args.id, { last_played_at: agoraUnix() });
        return r({ kind: "finished", exit_code: 0, synced: false, notice: "Jogo fechado. O save não foi sincronizado." });
      }
      if (cenario === "nuvem-indisponivel") throw `A pasta de sincronização (${estado.pasta_sync}) não está disponível. Confira se o OneDrive ou o serviço de nuvem está ativo, ou jogue sem sincronizar.`;
      if ((cenario === "conflito" || cenario === "save-sumiu") && !o.conflito) {
        return r({
          kind: "conflict",
          local: cenario === "save-sumiu" ? { updated_at: null, files: 0, bytes: 0 } : { updated_at: agoraUnix() - 1800, files: 4, bytes: 421888 },
          cloud: { updated_at: agoraUnix() - 7200, files: 3, bytes: 398336, device: "PC-QUARTO" },
        });
      }
      if (args.id === 2 && !o.forcar) return r({ kind: "locked", pc: "PC-QUARTO" });
      if (cenario === "loja-espera") {
        const mudar = (st: string) => window.dispatchEvent(new CustomEvent("sgs:mock-jogo", { detail: { id: args.id, estado: st } }));
        mudar("abrindo");
        const cancelou = new Promise<boolean>((resolve) => { cancelarEspera = () => resolve(true); });
        await espera(900);
        mudar("loja_espera");
        // Os testes avançam com estes eventos: por tempo, uma máquina ocupada perderia o estado.
        const evento = (nome: string) => new Promise<boolean>((resolve) => window.addEventListener(nome, () => resolve(false), { once: true }));
        if (await Promise.race([cancelou, evento("sgs:loja-respondida")])) return r({ kind: "cancelled" });
        mudar("jogando");
        await evento("sgs:jogo-fechou");
        mudar("conferindo");
        await evento("sgs:save-conferido");
      } else if (cenario === "parada") {
        window.dispatchEvent(new CustomEvent("sgs:mock-jogo", { detail: { id: args.id, estado: "jogando" } }));
        await new Promise<void>((resolve) => { terminarJogo = resolve; });
      } else await espera(600);
      if (cenario === "conflito-ao-fechar" && conflitoFora) {
        marcar(args.id, { last_played_at: agoraUnix() });
        return r({ kind: "finished", exit_code: 0, synced: false, notice: "PC-QUARTO enviou um save enquanto você jogava aqui. Nada foi trocado: escolha qual manter.", ...ladosDoConflito() });
      }
      marcar(args.id, { last_played_at: agoraUnix(), last_sync_at: agoraUnix() });
      return r({ kind: "finished", exit_code: 0, synced: true, notice: "Save enviado para a pasta de sincronização." });
    }
    case "capa_do_jogo":
      return r(null);
    case "arte_do_jogo": {
      // Arte pública da Steam só para dar realismo às capturas; jogos sem id ficam sem arte.
      const nome = jogos.find((j) => j.id === args.id)?.name ?? "";
      const steam = Object.entries(STEAM).find(([n]) => nome.startsWith(n))?.[1];
      const arquivo = { header: "header.jpg", hero: "library_hero.jpg", logo: "logo.png", cover: "library_600x900.jpg" }[args.tipo as string];
      return r(steam && arquivo ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steam}/${arquivo}` : null);
    }
    case "versoes":
      return r(versoes.map((v) => ({ ...v })));
    case "guardar_versao": {
      const v = versoes.find((x) => x.id === args.versao);
      if (v) Object.assign(v, { guardada: Boolean(args.guardar), nome: args.guardar ? String(args.nome).trim() : "" });
      return r(undefined);
    }
    case "restaurar_versao":
      return r("C:/Users/voce/AppData/Local/sync-game-save/state/1/backups/1793920300_restaurar");
    case "conquistas": {
      const g = jogos.find((j) => j.id === args.id);
      if (cenario === "preview" && g && !PLACAR[g.name]) throw "Este jogo não tem conquistas na Steam.";
      consultadas.add(Number(args.id));
      return r(conquistasDoJogo(g));
    }
    case "resumos_conquistas":
      // Os testes simulam uma conquista desbloqueada fora do app.
      Object.assign(PLACAR, (window as { __placar?: typeof PLACAR }).__placar);
      return r(resumosConquistas());
    case "definir_credenciais_steam": {
      const chave = String(args.chave).trim();
      const steamId = String(args.steamId).trim();
      estado = { ...estado, steam_configurada: chave !== "" && steamId !== "", steam_id: steamId || "76561198000000000" };
      return r(undefined);
    }
    case "definir_chave_steamgriddb": {
      const chave = String(args.chave).trim();
      estado = { ...estado, steamgriddb_configurada: chave !== "" };
      return r(undefined);
    }
    case "instalacoes":
      // O jogo 4 fica sem dados, como um jogo que não está mais instalado.
      return r(jogos.filter((j) => j.id !== 4).map((j) => ({ id: j.id, bytes: ((j.id * 37) % 23) * 1.3e9 + 4e8, instalado_em: agora0 - ((j.id * 5) % 11) * 86400 })));
    case "conquistas_hub":
      return r(conquistasHub());
    case "temas":
      return r({ atual: temaAtual, temas });
    case "definir_tema": {
      const id = String(args.id);
      if (!temas.some((t) => t.id === id)) throw "Este tema não está instalado. Abra as configurações e escolha outro.";
      temaAtual = id;
      localStorage.setItem(CHAVE_TEMA, id);
      return r({ atual: temaAtual, temas });
    }
    default:
      throw `Comando desconhecido: ${cmd}`;
  }
}
