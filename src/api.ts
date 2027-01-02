
/** Loja que instalou o jogo e quem sincroniza o save dele. */
export type Loja = { nome: "steam" | "epic"; id: string; lancamento?: string; nuvem: "loja" | "app" };

export type Game = {
  id: number;
  name: string;
  exe: string;
  install_dir: string | null;
  catalog_id: number | null;
  save_paths: string[];
  base_digest: string | null;
  last_sync_at: number | null;
  playtime_secs: number;
  last_played_at: number | null;
  loja?: Loja;
  /** O que a Steam registrou, com partidas abertas fora do app. Não decide nada sobre o save. */
  jogado_na_loja?: number;
  tempo_na_loja?: number;
  /** Comparação real com a pasta de sincronização. Falta enquanto o app ainda não conferiu. */
  save?: EstadoSave;
};

/** `pc` é quem enviou a versão guardada na pasta. */
export type EstadoSave = { id: number; estado: "vazio" | "em_dia" | "enviar" | "receber" | "conflito" | "sem_save" | "indisponivel"; pc: string };

export type TipoArte = "header" | "hero" | "logo" | "cover";

export type NewGame = Pick<Game, "name" | "exe" | "install_dir" | "catalog_id" | "save_paths" | "loja">;

export type Estado = {
  pasta_sync: string | null;
  nome_pc: string;
  catalogo_pronto: boolean;
  operacoes_interrompidas: string[];
  steam_configurada: boolean;
  steam_id: string | null;
  steamgriddb_configurada: boolean;
  /** Versões guardadas por jogo na pasta de sincronização; 0 guarda todas. */
  manter_versoes: number;
  iniciar_com_sistema: boolean;
  tela_cheia: boolean;
  abrir_em_tela_cheia: boolean;
  /** Dados iguais em todos os PCs, como o tempo de jogo. `pcs` começa por este; vazio até a primeira conferência. */
  perfil?: { pcs: string[]; problema: string };
  /** Partidas que o app não viu terminar, até o usuário dispensar o aviso. `quando` é o começo. */
  partidas_interrompidas?: PartidaInterrompida[];
  /** Os saves guardados não estão saindo deste PC. Vazio quando está tudo certo. */
  alerta_nuvem?: string;
};

export type PartidaInterrompida = { id: number; nome: string; quando: number };

/** Jogo da biblioteca instalado por uma loja, mas que ainda abre direto pelo executável. */
export type LojaSemVinculo = { id: number; loja: Loja["nome"]; id_na_loja: string };

export type Nivel = "Common" | "Uncommon" | "Rare" | "UltraRare";

export type Conquista = {
  id: string;
  name: string;
  description: string;
  icon: string;
  icon_gray: string;
  hidden: boolean;
  unlocked: boolean;
  unlock_time: number | null;
  percent: number | null;
  tier: Nivel | null;
};

export type Conquistas = {
  set: { achievements: Conquista[]; progress_known: boolean };
  summary: { unlocked: number; total: number; percent: number; complete: boolean; by_tier: Record<string, number> };
  from_cache: boolean;
  fetched_at: number;
  notice: string | null;
};

/** Progresso já guardado neste PC. Falta para os jogos que o app ainda não consultou. */
export type ResumoConquistas = { id: number; unlocked: number; total: number; progress_known: boolean; fetched_at: number; recentes: Conquista[]; proxima: Conquista | null };

export type Tema = {
  id: string;
  name: string;
  author: string;
  version: string;
  builtin: boolean;
  tokens: Record<string, string>;
};

export type Temas = { atual: string; temas: Tema[] };

export type MarcoHub = {
  id: string;
  nome: string;
  descricao: string;
  nivel: "bronze" | "prata" | "ouro";
  progresso: number;
  alvo: number;
  unidade: string;
  desbloqueada: boolean;
};

export type ConquistasHub = {
  conquistas: MarcoHub[];
  desbloqueadas: number;
  total: number;
  horas: number;
  jogos: number;
  sequencia_atual: number;
  melhor_sequencia: number;
  jogos_completos: number;
};

export type VerificacaoPasta = {
  exists: boolean;
  writable: boolean;
  has_data: boolean;
  games: string[];
  message: string | null;
};

export type SaveCandidate = { logical: string; resolved: string; exists: boolean; files: number; bytes?: number; selected: boolean };

/** Pasta descoberta pela mudança entre a captura e o fim do jogo. */
export type SaveDescoberto = { logical: string; resolved: string; added: number; removed: number; bytes: number };

export type Reconhecimento = {
  name: string;
  catalog_id: number | null;
  confidence: "High" | "Low" | "None";
  exe: string | null;
  save_candidates: SaveCandidate[];
  has_registry?: boolean;
  alternatives: { id: number; name: string }[];
};

export type ResultadoVarredura = { recognized: [string, Reconhecimento][]; needs_confirmation: [string, Reconhecimento][]; unknown: [string, Reconhecimento][]; errors: [string, string][] };

export type JogoDaLoja = {
  loja: Loja;
  pasta: string;
  reconhecimento: Reconhecimento;
  /** Se a loja guarda o save deste jogo na nuvem dela. */
  nuvem: "sim" | "nao" | "desconhecida";
  /** Jogo da biblioteca que usa a mesma instalação. */
  ja_na_biblioteca: number | null;
  vinculado: boolean;
};

export type JogosDasLojas = { lojas: { loja: Loja["nome"]; encontrada: boolean; erro: string | null }[]; jogos: JogoDaLoja[]; catalogo: boolean };

export type ResumoLadoConflito = { updated_at: number | null; files: number; bytes: number; device?: string };

/** `tempo_secs` é o tempo de jogo quando a versão foi criada; falta nas versões antigas. */
export type VersaoSave = { id: string; arquivos: number; bytes: number; nome: string; guardada: boolean; tempo_secs: number | null; igual_local: boolean };

export type ResultadoJogar =
  | { kind: "conflict"; local?: ResumoLadoConflito; cloud?: ResumoLadoConflito }
  | { kind: "locked"; pc: string }
  /** O usuário desistiu de esperar a loja abrir o jogo. */
  | { kind: "cancelled" }
  /** Com `local` e `cloud`, outro PC enviou um save durante a partida e falta escolher. */
  | { kind: "finished"; exit_code: number; synced: boolean; notice: string; local?: ResumoLadoConflito; cloud?: ResumoLadoConflito };

export type ResultadoPrimeiroBackup =
  | { kind: "created" | "already_synced" | "nothing_to_backup" | "needs_decision" | "store_decides" | "in_use" }
  | { kind: "locked"; pc: string };

export type OpcoesJogar = { forcar?: boolean; conflito?: "local" | "nuvem"; sem_sincronizar?: boolean };

/** O WebView nativo pode estar disponível antes da configuração do runtime Wails. */
const janelaNativa = typeof window === "undefined" ? undefined : window as Window & {
  _wails?: { environment?: unknown };
  chrome?: { webview?: unknown };
  webkit?: { messageHandlers?: { external?: unknown } };
};
export const emWails = !!(janelaNativa?._wails?.environment || janelaNativa?.chrome?.webview || janelaNativa?.webkit?.messageHandlers?.external);
/** Fora do app (navegador, testes), a interface usa dados simulados. */
export const emMock = !emWails;

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (emWails) {
    const comandos: Record<string, { metodo: string; argumentos: unknown[] }> = {
      estado: { metodo: "Estado", argumentos: [] },
      verificar_pasta_sync: { metodo: "VerificarPastaSync", argumentos: [args?.pasta] },
      definir_pasta_sync: { metodo: "DefinirPastaSync", argumentos: [args?.pasta] },
      definir_nome_pc: { metodo: "DefinirNomePc", argumentos: [args?.nome] },
      atualizar_catalogo: { metodo: "AtualizarCatalogo", argumentos: [] },
      reconhecer_pasta: { metodo: "ReconhecerPasta", argumentos: [args?.pasta] },
      converter_caminho: { metodo: "ConverterCaminho", argumentos: [args?.caminho] },
      converter_caminho_com_base: { metodo: "ConverterCaminhoComBase", argumentos: [args?.caminho, args?.base ?? ""] },
      listar_jogos: { metodo: "ListarJogos", argumentos: [] },
      versoes: { metodo: "Versoes", argumentos: [args?.id] },
      guardar_versao: { metodo: "GuardarVersao", argumentos: [args?.id, args?.versao, args?.nome, args?.guardar] },
      restaurar_versao: { metodo: "RestaurarVersao", argumentos: [args?.id, args?.versao] },
      temas: { metodo: "Temas", argumentos: [] },
      definir_tema: { metodo: "DefinirTema", argumentos: [args?.id] },
      descobrir_save: { metodo: "DescobrirSave", argumentos: [args?.exe] },
      candidatos_save: { metodo: "CandidatosSave", argumentos: [args?.exe] },
      capa_do_jogo: { metodo: "CapaDoJogo", argumentos: [args?.id] },
      arte_do_jogo: { metodo: "ArteDoJogo", argumentos: [args?.id, args?.tipo] },
      conquistas: { metodo: "Conquistas", argumentos: [args?.id, args?.forcar ?? null] },
      resumos_conquistas: { metodo: "ResumosConquistas", argumentos: [] },
      instalacoes: { metodo: "Instalacoes", argumentos: [] },
      conquistas_hub: { metodo: "ConquistasHub", argumentos: [] },
      definir_credenciais_steam: { metodo: "DefinirCredenciaisSteam", argumentos: [args?.chave, args?.steamId] },
      definir_chave_steamgriddb: { metodo: "DefinirChaveSteamGridDB", argumentos: [args?.chave] },
      definir_manter_versoes: { metodo: "DefinirManterVersoes", argumentos: [args?.quantidade] },
      definir_iniciar_com_sistema: { metodo: "DefinirIniciarComSistema", argumentos: [args?.ligar] },
      definir_tela_cheia: { metodo: "DefinirTelaCheia", argumentos: [args?.ligar] },
      definir_abrir_em_tela_cheia: { metodo: "DefinirAbrirEmTelaCheia", argumentos: [args?.ligar] },
      na_bandeja: { metodo: "NaBandeja", argumentos: [] },
      estados_dos_saves: { metodo: "EstadosDosSaves", argumentos: [] },
      lados_do_conflito: { metodo: "LadosDoConflito", argumentos: [args?.id] },
      resolver_conflito: { metodo: "ResolverConflito", argumentos: [args?.id, args?.escolha] },
      abrir_backups: { metodo: "AbrirBackups", argumentos: [args?.id] },
      escolher_candidato_catalogo: { metodo: "EscolherCandidatoCatalogo", argumentos: [args?.pasta, args?.id] },
      varrer_pasta: { metodo: "VarrerPasta", argumentos: [args?.pasta, args?.profundidade] },
      jogos_das_lojas: { metodo: "JogosDasLojas", argumentos: [] },
      vincular_loja: { metodo: "VincularLoja", argumentos: [args?.id, args?.loja] },
      lojas_sem_vinculo: { metodo: "LojasSemVinculo", argumentos: [] },
      mostrar_loja: { metodo: "MostrarLoja", argumentos: [args?.id] },
      cancelar_espera: { metodo: "CancelarEspera", argumentos: [args?.id] },
      dispensar_partidas: { metodo: "DispensarPartidas", argumentos: [] },
      primeiro_backup: { metodo: "PrimeiroBackup", argumentos: [args?.id] },
      sair_app: { metodo: "SairApp", argumentos: [] },
      abrir_pasta_de_logs: { metodo: "AbrirPastaDeLogs", argumentos: [] },
      avisos: { metodo: "Avisos", argumentos: [] },
      voltar_ao_jogo: { metodo: "VoltarAoJogo", argumentos: [args?.id] },
      jogar: { metodo: "Jogar", argumentos: [args?.id, args?.opcoes ?? null] },
      parar_jogo: { metodo: "PararJogo", argumentos: [args?.id] },
      forcar_parada_jogo: { metodo: "ForcarParadaJogo", argumentos: [args?.id] },
      adicionar_jogo: { metodo: "AdicionarJogo", argumentos: [args?.jogo] },
      editar_jogo: { metodo: "EditarJogo", argumentos: [args?.id, args?.jogo] },
      remover_jogo: { metodo: "RemoverJogo", argumentos: [args?.id] },
    };
    const comando = comandos[cmd];
    if (comando) {
      return import("@wailsio/runtime").then(({ Call }) => Call.ByName(`main.App.${comando.metodo}`, ...comando.argumentos)) as Promise<T>;
    }
    return Promise.reject(new Error("Esta versão ainda não consegue abrir sua biblioteca."));
  }
  // Só o navegador carrega os dados simulados: no app, eles não pesam na abertura.
  return import("./mock").then((m) => m.mock<T>(cmd, args));
}
export const api = {
  sobre: async () => {
    if (emWails) {
      const { Call } = await import("@wailsio/runtime");
      return await Call.ByName("main.App.Sobre") as { nome: string; versao: string; build: string };
    }
    return call<{ nome: string; versao: string; build: string }>("sobre");
  },
  estado: () => call<Estado>("estado"),
  verificarPastaSync: (pasta: string) => call<VerificacaoPasta>("verificar_pasta_sync", { pasta }),
  definirPastaSync: (pasta: string) => call<VerificacaoPasta>("definir_pasta_sync", { pasta }),
  definirNomePc: (nome: string) => call<void>("definir_nome_pc", { nome }),
  atualizarCatalogo: () => call<number>("atualizar_catalogo"),
  escolherCandidatoCatalogo: (pasta: string, id: number) => call<Reconhecimento>("escolher_candidato_catalogo", { pasta, id }),
  varrerPasta: (pasta: string, profundidade: number) => call<ResultadoVarredura>("varrer_pasta", { pasta, profundidade }),
  jogosDasLojas: () => call<JogosDasLojas>("jogos_das_lojas"),
  vincularLoja: (id: number, loja: Loja) => call<void>("vincular_loja", { id, loja }),
  lojasSemVinculo: () => call<LojaSemVinculo[]>("lojas_sem_vinculo"),
  mostrarLoja: (id: number) => call<void>("mostrar_loja", { id }),
  cancelarEspera: (id: number) => call<boolean>("cancelar_espera", { id }),
  dispensarPartidas: () => call<void>("dispensar_partidas"),
  sairDoApp: () => call<void>("sair_app"),
  abrirPastaDeLogs: () => call<void>("abrir_pasta_de_logs"),
  avisos: () => call<{ quando: number; texto: string }[]>("avisos"),
  voltarAoJogo: (id: number) => call<boolean>("voltar_ao_jogo", { id }),
  primeiroBackup: (id: number) => call<ResultadoPrimeiroBackup>("primeiro_backup", { id }),
  reconhecerPasta: (pasta: string) => call<Reconhecimento>("reconhecer_pasta", { pasta }),
  converterCaminho: (caminho: string, base?: string | null) =>
    base ? call<string>("converter_caminho_com_base", { caminho, base }) : call<string>("converter_caminho", { caminho }),
  descobrirPastaSave: (exe: string) => call<number>("descobrir_save", { exe }),
  candidatosSave: (exe: string) => call<SaveDescoberto[]>("candidatos_save", { exe }),
  listarJogos: () => call<Game[]>("listar_jogos"),
  adicionarJogo: (jogo: NewGame) => call<number>("adicionar_jogo", { jogo }),
  editarJogo: (id: number, jogo: NewGame) => call<void>("editar_jogo", { id, jogo }),
  removerJogo: (id: number) => call<void>("remover_jogo", { id }),
  jogar: (id: number, opcoes?: OpcoesJogar) => call<ResultadoJogar>("jogar", { id, opcoes }),
  pararJogo: (id: number) => call<boolean | null>("parar_jogo", { id }),
  forcarParadaJogo: (id: number) => call<boolean>("forcar_parada_jogo", { id }),
  capaDoJogo: (id: number) => call<string | null>("capa_do_jogo", { id }),
  arteDoJogo: (id: number, tipo: TipoArte) => call<string | null>("arte_do_jogo", { id, tipo }),
  versoes: (id: number) => call<VersaoSave[]>("versoes", { id }),
  guardarVersao: (id: number, versao: string, nome: string, guardar: boolean) => call<void>("guardar_versao", { id, versao, nome, guardar }),
  restaurarVersao: (id: number, versao: string) => call<string>("restaurar_versao", { id, versao }),
  conquistas: (id: number, forcar = false) => call<Conquistas>("conquistas", { id, forcar }),
  definirCredenciaisSteam: (chave: string, steamId: string) =>
    call<void>("definir_credenciais_steam", { chave, steamId }),
  definirChaveSteamGridDB: (chave: string) => call<void>("definir_chave_steamgriddb", { chave }),
  definirManterVersoes: (quantidade: number) => call<void>("definir_manter_versoes", { quantidade }),
  definirIniciarComSistema: (ligar: boolean) => call<void>("definir_iniciar_com_sistema", { ligar }),
  naBandeja: () => call<boolean>("na_bandeja"),
  definirTelaCheia: (ligar: boolean) => call<void>("definir_tela_cheia", { ligar }),
  definirAbrirEmTelaCheia: (ligar: boolean) => call<void>("definir_abrir_em_tela_cheia", { ligar }),
  estadosDosSaves: () => call<EstadoSave[]>("estados_dos_saves"),
  ladosDoConflito: (id: number) => call<{ local: ResumoLadoConflito; cloud: ResumoLadoConflito }>("lados_do_conflito", { id }),
  resolverConflito: (id: number, escolha: "local" | "nuvem") => call<void>("resolver_conflito", { id, escolha }),
  abrirBackups: (id: number) => call<void>("abrir_backups", { id }),
  resumosConquistas: () => call<ResumoConquistas[]>("resumos_conquistas"),
  instalacoes: () => call<{ id: number; bytes: number; instalado_em: number }[]>("instalacoes"),
  conquistasHub: () => call<ConquistasHub>("conquistas_hub"),
  temas: () => call<Temas>("temas"),
  definirTema: (id: string) => call<Temas>("definir_tema", { id }),
};

export type Atualizacao = {
  versao: string;
  atual: string;
  notas: string | null;
};

/** Procura uma atualização no canal configurado. No navegador simulado nunca há uma. */
export async function verificarAtualizacao(): Promise<Atualizacao | null> {
  if (emWails) {
    const { Call } = await import("@wailsio/runtime");
    return (await Call.ByName("main.App.VerificarAtualizacao")) as Atualizacao | null;
  }
  return null;
}

/** Baixa, instala e reabre o app. Só termina se algo der errado (o app reinicia). */
export async function instalarAtualizacao(): Promise<void> {
  if (emWails) {
    const { Call } = await import("@wailsio/runtime");
    await Call.ByName("main.App.InstalarAtualizacao");
    return;
  }
}

/** Abre o seletor nativo de pasta. No navegador simulado devolve um caminho de exemplo. */
export async function escolherPasta(titulo: string): Promise<string | null> {
  if (emWails) {
    const { Dialogs } = await import("@wailsio/runtime");
    return (await Dialogs.OpenFile({ Title: titulo, CanChooseDirectories: true, CanChooseFiles: false })) || null;
  }
  return "C:/Exemplo/Pasta";
}

export async function escolherArquivoExe(titulo: string): Promise<string | null> {
  if (emWails) {
    const { Dialogs } = await import("@wailsio/runtime");
    return (await Dialogs.OpenFile({ Title: titulo, CanChooseFiles: true, Filters: [{ DisplayName: "Programas", Pattern: "*.exe" }] })) || null;
  }
  return "C:/Exemplo/jogo.exe";
}

export async function escolherArquivoSave(titulo: string): Promise<string | null> {
  if (emWails) {
    const { Dialogs } = await import("@wailsio/runtime");
    return (await Dialogs.OpenFile({ Title: titulo, CanChooseFiles: true, CanChooseDirectories: false })) || null;
  }
  return "C:/Exemplo/save.sav";
}

export function aoMudarEstadoDoJogo(fn: (id: number, estado: string) => void): Promise<() => void> {
  if (emWails) {
    return import("@wailsio/runtime").then(({ Events }) => Events.On("jogo-estado", (e) => {
      const dados = e.data as { id: number; estado: string };
      fn(dados.id, dados.estado);
    }));
  }
  const tratar = (e: Event) => { const { id, estado } = (e as CustomEvent<{ id: number; estado: string }>).detail; fn(id, estado); };
  window.addEventListener("sgs:mock-jogo", tratar);
  return Promise.resolve(() => window.removeEventListener("sgs:mock-jogo", tratar));
}

/** Escuta um evento do app; no navegador, o mesmo nome chega como CustomEvent `sgs:<nome>`. */
function aoReceber<T>(nome: string, fn: (dados: T) => void): Promise<() => void> {
  if (emWails) return import("@wailsio/runtime").then(({ Events }) => Events.On(nome as never, (e: { data: unknown }) => fn(e.data as T)));
  const tratar = (e: Event) => fn((e as CustomEvent<T>).detail);
  window.addEventListener(`sgs:${nome}`, tratar);
  return Promise.resolve(() => window.removeEventListener(`sgs:${nome}`, tratar));
}

/** O app percebeu que algum save mudou ou enviou um sozinho. */
export const aoMudarSaves = (fn: () => void) => aoReceber<unknown>("saves-estado", () => fn());
/** Chegaram dados de outro PC, como tempo de jogo. */
export const aoMudarPerfil = (fn: () => void) => aoReceber<unknown>("perfil-mudou", () => fn());
export const aoMudarTelaCheia = (fn: (ligada: boolean) => void) => aoReceber<boolean>("tela-cheia", fn);
/** A janela foi escondida na bandeja (`true`) ou voltou. */
export const aoMudarBandeja = (fn: (escondida: boolean) => void) => aoReceber<boolean>("na-bandeja", fn);

/** Mensagem de erro em português, venha do Go (texto) ou do navegador. */
export function textoDoErro(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Algo deu errado. Tente de novo.";
}

/** Ações do controle lidas no Go (só chegam com a janela visível e focada). */
export function aoUsarControle(fn: (acao: string, dispositivo: string) => void): Promise<() => void> {
  if (emWails) {
    return import("@wailsio/runtime").then(({ Events }) => Events.On("controle-acao", (e) => {
      const dados = e.data as { acao: string; dispositivo: string };
      fn(dados.acao, dados.dispositivo);
    }));
  }
  return Promise.resolve(() => {});
}
