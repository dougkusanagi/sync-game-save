import { Atalho } from "./Atalho";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, aoMudarEstadoDoJogo, aoMudarPerfil, aoMudarSaves, aoMudarTelaCheia, aoUsarControle, emMock, textoDoErro, verificarAtualizacao, type Atualizacao, type Estado, type Game, type LojaSemVinculo, type OpcoesJogar, type ResumoConquistas, type ResumoLadoConflito, type Temas } from "./api";
import { Icone } from "./Icone";
import { Marca } from "./Marca";
import { Fundo, useAmbiente, useRepouso } from "./Fundo";
import { daPlataforma, plataformasCom, type PlataformaLib } from "./Plataforma";
import { useArte } from "./useCapa";
import { GLYPHS } from "./nav/input.js";
import * as focus from "./nav/focus.js";
import { initInput } from "./nav/input.js";
import { voltar } from "./voltar";
import { som } from "./som";
import { esperandoLoja, precisaDeAtencao, textoDoEnvio, type EstadoCard } from "./estadoSync";
import { acharTema, aplicarTema, revelarTema } from "./temas";
import { AddGame } from "./screens/AddGame";
import { Biblioteca, type FiltroLib } from "./screens/Biblioteca";
import { Busca } from "./screens/Busca";
import { Conquistas } from "./screens/Conquistas";
import { ConquistasHub } from "./screens/ConquistasHub";
import { Conflito, Configuracoes, EditarJogo, EsperaLoja, PararJogo, Remover, SemSync, Sobre, SomConfig, Travado, Versoes } from "./screens/Dialogos";
import { jogosDoInicio } from "./inicio";
import { guardarOrdem, lerOrdem, type Instalacao, type OrdemLib } from "./ordem";
import { corDoNome, Inicio } from "./screens/Inicio";
import { Jogo } from "./screens/Jogo";
import { Menu, type ItemDoMenu, type SecaoDoMenu } from "./screens/Menu";
import { Sincronizacao, type Envio } from "./screens/Sincronizacao";
import { Trofeus } from "./screens/Trofeus";
import { AvisosDoApp } from "./screens/AvisosDoApp";
import { NOME_LOJA } from "./lojas";
import { EscolherOpcao, TecladoNaTela } from "./screens/Entrada";
import { Comandos, Descanso, useDescanso } from "./screens/Imersivo";
import { Wizard } from "./screens/Wizard";

// Os ouvintes de teclado e controle são globais e só podem ser registrados uma vez
// (o React em desenvolvimento executa os efeitos duas vezes).
let entradaIniciada = false;


type Aba = "inicio" | "biblioteca" | "conquistas";
/** "jogo" e "lista" (as conquistas de um jogo) abrem por cima de uma das abas. */
type Tela = Aba | "jogo" | "lista";

/** As telas principais, na ordem das abas: id, ação, nome e ícone. */
const ABAS = [["inicio", "home", "Início", "home"], ["biblioteca", "library", "Biblioteca", "library"], ["conquistas", "trophies", "Conquistas", "trophy"]] as const;

type Camada =
  | { tipo: "adicionar" }
  | { tipo: "config" }
  | { tipo: "sobre" }
  | { tipo: "conquistas-hub" }
  | { tipo: "versoes"; jogo: Game; restaurar?: string }
  | { tipo: "menu"; secao?: SecaoDoMenu }
  | { tipo: "editar"; jogo: Game }
  | { tipo: "remover"; jogo: Game }
  | { tipo: "parar"; jogo: Game }
  | { tipo: "espera"; jogo: Game }
  | { tipo: "conflito"; jogo: Game; local?: ResumoLadoConflito; nuvem?: ResumoLadoConflito; semAbrir?: boolean }
  | { tipo: "comandos" }
  | { tipo: "travado"; jogo: Game; pc: string }
  | { tipo: "semsync"; jogo: Game; mensagem: string };

export default function App() {
  const raiz = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [jogos, setJogos] = useState<Game[]>([]);
  const [cards, setCards] = useState<Record<number, EstadoCard>>({});
  const [camadas, setCamadas] = useState<Camada[]>([]);
  const [aviso, setAviso] = useState<{ texto: string; tom: "ok" | "warn" | "danger" } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [atualizacao, setAtualizacao] = useState<Atualizacao | null>(null);
  const [temas, setTemas] = useState<Temas | null>(null);
  const [escolhido, setDestaque] = useState<Game | null>(null);
  const [agora, setAgora] = useState(() => new Date());
  const [tela, setTela] = useState<Tela>("inicio");
  // Aba que abriu a página do jogo ou a lista de conquistas: é para ela que o Voltar leva.
  const [origem, setOrigem] = useState<Aba>("inicio");
  // A lista de conquistas também abre pela página do jogo, e volta para ela.
  const [listaDoJogo, setListaDoJogo] = useState(false);
  const [conquistaInicial, setConquistaInicial] = useState<string | null>(null);
  const [envio, setEnvio] = useState<Envio>({ ocupado: false, resultados: {} });
  const [resumos, setResumos] = useState<Record<number, ResumoConquistas>>({});
  const [buscandoConquistas, setBuscandoConquistas] = useState(false);
  const consultados = useRef(new Set<number>());
  /** Conta os diálogos fechados: a página do jogo relê as versões, que podem ter mudado. */
  const [revisao, setRevisao] = useState(0);
  // Busca, filtro e ordenação da Biblioteca ficam aqui para continuarem quando
  // o usuário vai ao Início e volta (ou abre e fecha um diálogo).
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroLib>("todos");
  const [plataforma, setPlataforma] = useState<PlataformaLib>("todas");
  const [ordem, setOrdem] = useState<OrdemLib>(() => lerOrdem("biblioteca"));
  const [ordemInicio, setOrdemInicio] = useState<OrdemLib>(() => lerOrdem("inicio"));
  const [instalacoes, setInstalacoes] = useState<Record<number, Instalacao>>({});
  const ultimaTroca = useRef(0);
  const [dispositivo, setDispositivo] = useState<"keyboard" | "xbox" | "ps">("keyboard");
  // A plataforma escolhida pode ter perdido o último jogo.
  const plataformaAtual = plataformasCom(jogos).includes(plataforma) ? plataforma : "todas";
  const daAba = useMemo(() => daPlataforma(jogos, plataformaAtual), [jogos, plataformaAtual]);
  // Sem escolha (ou com a escolhida fora da aba do Início), o destaque é o último jogo jogado.
  const destaque = (escolhido && (tela !== "inicio" || daAba.some((j) => j.id === escolhido.id)) ? escolhido : jogosDoInicio(daAba, null, ordemInicio, { instalacoes, resumos })[0]) ?? null;
  const jogoDoFundo = useRepouso(destaque);
  const heroFundo = useArte(jogoDoFundo, "hero");
  const capaFundo = useArte(jogoDoFundo, "header");
  const ambiente = useAmbiente(heroFundo ?? capaFundo, jogoDoFundo ? corDoNome(jogoDoFundo.name) : "hsl(255 40% 26%)");
  const acoes = useRef<(acao: string) => boolean | void>(() => {});

  const [imersivo, setImersivo] = useState(false);
  // Sem o mouse, o cursor parado sobre a arte só atrapalha.
  const [semMouse, setSemMouse] = useState(false);
  // Campo que o controle quer preencher: uma lista ou um texto.
  const [campo, setCampo] = useState<HTMLSelectElement | HTMLInputElement | null>(null);
  const emUso = Object.values(cards).some(Boolean);
  const [descansando, acordar] = useDescanso(imersivo && !emUso && camadas.length === 0 && campo === null);
  const acordarRef = useRef(acordar);
  acordarRef.current = acordar;

  const [semVinculo, setSemVinculo] = useState<LojaSemVinculo[]>([]);
  /** O que o aviso de jogo esperando a loja precisa saber, sem refazer o ouvinte a cada mudança. */
  const agoraRef = useRef({ jogos, livre: false });
  agoraRef.current = { jogos, livre: camadas.length === 0 && campo === null };

  const pedido = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const [e, j] = await Promise.all([api.estado(), api.listarJogos()]);
      if (n !== pedido.current) return;
      setEstado(e);
      setImersivo(e.tela_cheia);
      // Mantém a última comparação até a nova chegar: conferir os arquivos pode demorar.
      setJogos((antes) => j.map((g) => ({ ...g, save: antes.find((a) => a.id === g.id && a.last_sync_at === g.last_sync_at && a.last_played_at === g.last_played_at)?.save })));
      setFalha(null);
    } catch (err) {
      setFalha(textoDoErro(err));
      return;
    }
    const saves = await api.estadosDosSaves().catch(() => []);
    if (n === pedido.current) setJogos((l) => l.map((g) => ({ ...g, save: saves?.find((s) => s.id === g.id) })));
  }, []);

  const lerResumos = useCallback(async () => {
    const l = await api.resumosConquistas().catch(() => []);
    const novos = Object.fromEntries((l ?? []).map((r) => [r.id, r]));
    // A leitura se repete a cada minuto: sem novidade, a tela não é redesenhada.
    setResumos((antes) => (JSON.stringify(antes) === JSON.stringify(novos) ? antes : novos));
    return l ?? [];
  }, []);

  // Completa as conquistas aos poucos, um jogo por vez: só o que falta ou passou de um dia, uma vez por sessão.
  const ids = jogos.map((j) => j.id).join();
  useEffect(() => {
    if (!ids) return;
    let vivo = true;
    void (async () => {
      const guardados = await lerResumos();
      const ontem = Date.now() / 1000 - 86400;
      const faltam = jogos.filter((j) => j.loja?.nome !== "epic" && !consultados.current.has(j.id) && !guardados.some((r) => r.id === j.id && r.fetched_at > ontem));
      setBuscandoConquistas(faltam.length > 0);
      for (const j of faltam) {
        if (!vivo) return;
        consultados.current.add(j.id);
        // Sem conquistas, sem conta ou sem internet: o jogo só fica sem o número.
        const achou = await api.conquistas(j.id).then(() => true, () => false);
        if (achou) await lerResumos();
      }
      if (vivo) setBuscandoConquistas(false);
    })();
    return () => {
      vivo = false;
    };
  }, [ids, lerResumos]);

  // Jogos instalados por uma loja que ainda abrem direto pelo arquivo. Só lê arquivos deste PC.
  const ligados = jogos.filter((j) => j.loja).length;
  useEffect(() => {
    if (!ids) return;
    let vivo = true;
    api.lojasSemVinculo().then(
      (l) => vivo && setSemVinculo(l ?? []),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [ids, ligados]);

  // O que foi desbloqueado fora do app aparece ao voltar para ele e a cada minuto. Só lê arquivos deste PC.
  useEffect(() => {
    if (!ids) return;
    const reler = () => {
      if (!document.hidden) void lerResumos();
    };
    const relogio = window.setInterval(reler, 60_000);
    window.addEventListener("focus", reler);
    return () => {
      window.clearInterval(relogio);
      window.removeEventListener("focus", reler);
    };
  }, [ids, lerResumos]);

  // Ler as pastas pode demorar: só busca o tamanho e a data de instalação quando a tela usa.
  const usaInstalacoes = tela === "biblioteca" || ordemInicio === "tamanho" || ordemInicio === "instalados";
  useEffect(() => {
    if (!usaInstalacoes || !ids) return;
    let vivo = true;
    api.instalacoes().then(
      (l) => vivo && setInstalacoes(Object.fromEntries((l ?? []).map((i) => [i.id, i]))),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [usaInstalacoes, ids]);

  useEffect(() => {
    const tirar = [aoMudarSaves(() => void carregar()), aoMudarPerfil(() => void carregar()), aoMudarTelaCheia(setImersivo)];
    return () => tirar.forEach((p) => void p.then((f) => f()));
  }, [carregar]);

  useEffect(() => {
    const mexer = (e: PointerEvent) => {
      if (e.movementX || e.movementY) setSemMouse(false);
    };
    window.addEventListener("pointermove", mexer, { passive: true });
    return () => window.removeEventListener("pointermove", mexer);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    setDestaque((d) => (d && jogos.some((j) => j.id === d.id) ? (jogos.find((j) => j.id === d.id) ?? null) : null));
  }, [jogos]);

  useEffect(() => {
    const t = window.setInterval(() => setAgora((a) => (Math.floor(a.getTime() / 60_000) === Math.floor(Date.now() / 60_000) ? a : new Date())), 5000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    api.temas()
      .then((t) => { setTemas(t); aplicarTema(acharTema(t)); })
      .catch(() => {});
  }, []);

  const trocarTema = async (id: string, origem?: Element) => {
    if (!temas || id === temas.atual) return;
    const anterior = acharTema(temas);
    revelarTema(temas.temas.find((t) => t.id === id) ?? null, origem);
    setTemas({ ...temas, atual: id });
    try {
      const atualizado = await api.definirTema(id);
      setTemas(atualizado);
    } catch (erro) {
      setTemas(temas);
      aplicarTema(anterior);
      mostrar(textoDoErro(erro), "danger");
    }
  };

  // Procura atualização ao abrir, sem atrapalhar o uso. A instalação fica em "Sobre".
  useEffect(() => {
    verificarAtualizacao()
      .then(setAtualizacao)
      .catch(() => {});
  }, []);

  const abrir = (c: Camada) => {
    som.tocar("painel");
    setCamadas((l) => [...l, c]);
  };
  const fechar = useCallback(() => {
    som.tocar("voltar");
    setCamadas((l) => l.slice(0, -1));
    setRevisao((n) => n + 1);
  }, []);
  /** Do menu, o diálogo entra no lugar dele: fechar volta direto à tela. */
  const trocar = (c: Camada) => {
    som.tocar("painel");
    setCamadas([c]);
  };
  const fecharTodas = () => {
    setCamadas([]);
    setRevisao((n) => n + 1);
  };

  // Foco, teclado e controle.
  useEffect(() => {
    if (!raiz.current || entradaIniciada) return;
    entradaIniciada = true;
    focus.init(raiz.current);
    const tratar = (acao: string, { controle = false }: { controle?: boolean } = {}) => {
      setSemMouse(true);
      // Na tela de descanso, o primeiro botão só acorda o app.
      if (acordarRef.current()) return;
      // No controle, os gatilhos trocam de plataforma; nas outras telas e nos diálogos, andam pela lista.
      if (controle && (acao === "pageUp" || acao === "pageDown")) {
        // Com o gatilho preso, o controle repete a ação depressa demais para uma aba.
        if (Date.now() - ultimaTroca.current < 250) return;
        if (acoes.current(acao === "pageUp" ? "prevPlataforma" : "nextPlataforma")) {
          ultimaTroca.current = Date.now();
          return;
        }
      }
      if (acao === "up" || acao === "down" || acao === "left" || acao === "right") {
        if (!focus.move(acao)) som.tocar("limite", focus.current() as Element | null);
      }
      else if (acao === "pageUp" || acao === "pageDown") {
        if (!focus.page(acao === "pageUp" ? -1 : 1)) som.tocar("limite", focus.current() as Element | null);
      } else if (acao === "confirm") {
        const el = focus.current() as HTMLElement | null;
        if (el instanceof HTMLSelectElement || (controle && el instanceof HTMLInputElement && el.type !== "checkbox")) {
          som.tocar("painel");
          setCampo(el);
        } else if (el?.closest(".busca")) {
          // Enter na busca vai para o primeiro resultado.
          const lista = raiz.current?.querySelector("[data-lista]");
          if (lista) focus.focusFirst(lista);
        } else el?.click();
      }
      else if (acao === "back") {
        if (voltar()) som.tocar("voltar");
        else acoes.current("back");
      } else acoes.current(acao);
    };
    // No app, o controle é lido no Rust (funciona mesmo sem foco no WebView); no navegador, pela Gamepad API.
    initInput({ onDevice: (d: "keyboard" | "xbox" | "ps") => setDispositivo(d), onAction: tratar, gamepad: emMock });
    void aoUsarControle((acao, d) => {
      setDispositivo(/ps|playstation|dualsense|dualshock/i.test(d) ? "ps" : "xbox");
      tratar(acao, { controle: true });
    });
    document.addEventListener("sgs:focus", (e) => som.tocar("foco", (e as CustomEvent<Element>).detail));
    // Som genérico do clique. As ações com som próprio tocam antes e têm preferência.
    document.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>("button:not(:disabled), summary");
      if (el) som.tocar(el.dataset.som === "voltar" ? "voltar" : el.matches("[role=tab], [aria-pressed]") ? "aba" : "confirmar", el);
    });
    document.addEventListener("change", (e) => {
      const el = e.target as HTMLInputElement;
      if (el.type === "checkbox") som.tocar(el.checked ? "ligar" : "desligar", el);
      else if (el.matches("select")) som.tocar("aba", el);
    });
  }, []);

  // Foco inicial depois que a tela muda.
  const pronto = estado !== null;
  const semPasta = pronto && estado.pasta_sync === null;
  useEffect(() => {
    if (!pronto || camadas.length > 0 || !raiz.current) return;
    // Só escolhe um foco inicial se nada válido estiver focado; ao fechar um diálogo, o motor de foco
    // já devolveu o foco ao botão de origem e isso não pode ser desfeito.
    const atual = focus.current() as HTMLElement | null;
    if (!atual || !atual.isConnected || !raiz.current.contains(atual)) focus.focusFirst(raiz.current);
  }, [pronto, semPasta, jogos.length, camadas.length]);

  // Com algum jogo aberto, o som da interface fica em silêncio.
  useEffect(() => {
    som.definirJogando(Object.values(cards).some((c) => c === "jogando"));
  }, [cards]);

  // Andamento do jogo, vindo do Rust.
  useEffect(() => {
    let tirar = () => {};
    void aoMudarEstadoDoJogo((id, st) => {
      setCards((c) => ({ ...c, [id]: st === "pronto" || st === "erro" ? undefined : (st as EstadoCard) }));
      // A loja está parada: avisa na hora, a não ser que a pessoa esteja em outro diálogo.
      const jogo = agoraRef.current.jogos.find((j) => j.id === id);
      if (jogo && agoraRef.current.livre && (st === "loja_espera" || st === "loja_demora")) {
        som.tocar("aviso");
        setCamadas([{ tipo: "espera", jogo }]);
      }
    }).then((f) => (tirar = f));
    return () => tirar();
  }, []);

  // O jogo abriu, ou a espera acabou: o diálogo sai sozinho.
  useEffect(() => {
    setCamadas((l) => (l.some((c) => c.tipo === "espera" && !esperandoLoja(cards[c.jogo.id])) ? l.filter((c) => c.tipo !== "espera") : l));
  }, [cards]);

  const imersivoRef = useRef(imersivo);
  imersivoRef.current = imersivo;

  async function escolherSave(jogo: Game) {
    try {
      const lados = await api.ladosDoConflito(jogo.id);
      abrir({ tipo: "conflito", jogo, local: lados.local, nuvem: lados.cloud, semAbrir: true });
    } catch (err) {
      mostrar(`${jogo.name}: ${textoDoErro(err)}`, "danger");
    }
  }

  async function resolver(jogo: Game, escolha: "local" | "nuvem") {
    setCards((c) => ({ ...c, [jogo.id]: "salvando" }));
    try {
      await api.resolverConflito(jogo.id, escolha);
      mostrar(`${jogo.name}: ${escolha === "local" ? "o save deste PC foi enviado." : "o save da pasta de sincronização está neste PC."}`);
    } catch (err) {
      mostrar(`${jogo.name}: ${textoDoErro(err)}`, "danger");
    } finally {
      setCards((c) => ({ ...c, [jogo.id]: undefined }));
      void carregar();
    }
  }

  function mostrar(texto: string, tom: "ok" | "warn" | "danger" = "ok", efeito?: "sincronizado") {
    som.tocar(efeito ?? (tom === "danger" ? "erro" : tom === "warn" ? "aviso" : "sucesso"));
    setAviso({ texto, tom });
    window.setTimeout(() => setAviso((a) => (a?.texto === texto ? null : a)), 9000);
  }

  async function jogar(jogo: Game, opcoes?: OpcoesJogar) {
    // Jogo já aberto (ou abrindo): Jogar de novo não faz nada.
    if (cards[jogo.id] && !opcoes) return;
    som.tocar("jogar");
    setCards((c) => ({ ...c, [jogo.id]: "sincronizando" }));
    try {
      const r = await api.jogar(jogo.id, opcoes);
      if (r.kind === "conflict") abrir({ tipo: "conflito", jogo, local: r.local, nuvem: r.cloud });
      else if (r.kind === "locked") abrir({ tipo: "travado", jogo, pc: r.pc });
      else if (r.kind === "cancelled") mostrar(`${jogo.name}: o app parou de esperar. O save não foi alterado.`);
      else if (r.local && r.cloud) abrir({ tipo: "conflito", jogo, local: r.local, nuvem: r.cloud, semAbrir: true });
      // Deu tudo certo: em janela, nenhum aviso. Em tela cheia, o app volta à frente e confirma.
      else if (!r.synced) mostrar(`${jogo.name}: ${r.notice}`, "warn");
      // O som volta a ser permitido só depois que o estado "jogando" sai da tela.
      else
        window.setTimeout(() => {
          if (imersivoRef.current) mostrar(`${jogo.name}: ${r.notice}`, "ok", "sincronizado");
          else som.tocar("sincronizado");
        }, 200);
    } catch (err) {
      const msg = textoDoErro(err);
      // Pasta de sync fora do ar: oferece jogar mesmo assim, sem tocar nos saves.
      if (msg.includes("não está disponível")) abrir({ tipo: "semsync", jogo, mensagem: msg });
      else mostrar(`${jogo.name}: ${msg}`, "danger");
    } finally {
      setCards((c) => ({ ...c, [jogo.id]: undefined }));
      void carregar();
      if (jogo.loja?.nome !== "epic") void api.conquistas(jogo.id, true).then(lerResumos, () => {});
    }
  }

  /** Envia o save deste PC sem abrir o jogo. Nunca troca uma versão que já esteja na nuvem. */
  async function enviar(jogo: Game) {
    if (cards[jogo.id]) return;
    setCards((c) => ({ ...c, [jogo.id]: "salvando" }));
    try {
      const r = await api.primeiroBackup(jogo.id);
      const ok = r.kind === "created" || r.kind === "already_synced";
      mostrar(`${jogo.name}: ${textoDoEnvio(r)}`, ok ? "ok" : "warn");
    } catch (err) {
      mostrar(`${jogo.name}: ${textoDoErro(err)}`, "danger");
    } finally {
      setCards((c) => ({ ...c, [jogo.id]: undefined }));
      void carregar();
    }
  }

  function trocarPlataforma(p: PlataformaLib) {
    if (p === plataformaAtual) return;
    som.tocar("aba");
    setPlataforma(p);
    // No Início, a aba nova começa pelo último jogo jogado dela.
    if (tela === "inicio") setDestaque(jogosDoInicio(daPlataforma(jogos, p), null, ordemInicio, { instalacoes, resumos })[0] ?? null);
    window.requestAnimationFrame(() => {
      const lista = raiz.current?.querySelector<HTMLElement>(".shelf, .lib-grid");
      if (!lista) return;
      lista.scrollTo({ left: 0, top: 0 });
      // Quem clicou na aba continua nela; pelo teclado ou controle, o foco vai para os jogos.
      if (!document.activeElement?.matches("[role=tab]")) focus.focusFirst(lista);
    });
  }

  function verJogo(jogo: Game) {
    som.tocar("painel");
    setDestaque(jogo);
    if (tela !== "jogo" && tela !== "lista") setOrigem(tela);
    setTela("jogo");
    window.requestAnimationFrame(() => {
      const jogar = raiz.current?.querySelector<HTMLElement>(".jogo-cab .btn-play");
      if (jogar) focus.focus(jogar, { scroll: false });
    });
  }

  function verConquistas(jogo: Game, conquista: string | null = null) {
    som.tocar("painel");
    setConquistaInicial(conquista);
    setDestaque(jogo);
    setListaDoJogo(tela === "jogo");
    if (tela !== "jogo" && tela !== "lista") setOrigem(tela);
    setTela("lista");
  }

  function buscar(texto: string) {
    // No Início, digitar já leva aos resultados. O campo é o mesmo, então o cursor continua nele.
    if (tela !== "biblioteca") {
      if (!texto) return;
      setFiltro("todos");
      setTela("biblioteca");
    }
    setBusca(texto);
  }

  /** Envia os saves deste PC, um por vez. Nunca troca uma versão: com os dois lados mudados, a escolha é da pessoa. */
  async function enviarTudo() {
    if (envio.ocupado) return;
    const guardar = (id: number, texto: string) => setEnvio((e) => ({ ...e, resultados: { ...e.resultados, [id]: texto } }));
    setEnvio({ ocupado: true, resultados: {} });
    let falhas = 0;
    for (const j of jogos.filter((j) => j.save_paths.length > 0)) {
      if (cards[j.id]) {
        guardar(j.id, textoDoEnvio({ kind: "in_use" }));
        continue;
      }
      guardar(j.id, "Enviando…");
      try {
        const r = await api.primeiroBackup(j.id);
        if (r.kind !== "created" && r.kind !== "already_synced" && r.kind !== "store_decides") falhas++;
        guardar(j.id, textoDoEnvio(r));
      } catch (e) {
        falhas++;
        guardar(j.id, textoDoErro(e));
      }
    }
    setEnvio((e) => ({ ...e, ocupado: false }));
    if (falhas === 0) mostrar("Os saves deste PC foram conferidos e enviados.", "ok", "sincronizado");
    else mostrar(`${falhas === 1 ? "1 save não foi enviado" : `${falhas} saves não foram enviados`}. Veja o motivo no menu, em Sincronização.`, "warn");
    void carregar();
  }

  function parar(jogo: Game) {
    abrir({ tipo: esperandoLoja(cards[jogo.id]) ? "espera" : "parar", jogo });
  }

  async function ligarALoja(jogo: Game, v: LojaSemVinculo) {
    try {
      // A lista completa diz também quem cuida do save deste jogo.
      const achado = (await api.jogosDasLojas()).jogos.find((a) => a.loja.nome === v.loja && a.loja.id === v.id_na_loja);
      if (!achado) throw new Error(`Não achei mais este jogo na ${NOME_LOJA[v.loja]}. Confira se ele continua instalado.`);
      await api.vincularLoja(jogo.id, achado.loja);
      const quem = achado.loja.nuvem === "loja" ? `A ${NOME_LOJA[v.loja]}` : "O Sync Game Save";
      mostrar(`${jogo.name} agora abre pela ${NOME_LOJA[v.loja]}. ${quem} sincroniza o save; dá para trocar em Editar jogo.`);
      await carregar();
    } catch (err) {
      mostrar(`${jogo.name}: ${textoDoErro(err)}`, "danger");
    }
  }

  const destaqueSemVinculo = destaque?.loja ? undefined : semVinculo.find((v) => v.id === destaque?.id);
  const telaDaAba: Aba = tela === "jogo" || tela === "lista" ? origem : tela;

  // Atalhos de tela (teclado, controle e cliques na legenda). Só valem sem diálogo aberto.
  acoes.current = (acao: string) => {
    if (acao === "menu") {
      void api.definirTelaCheia(!imersivo).catch((err) => mostrar(textoDoErro(err), "danger"));
      return;
    }
    // O mesmo botão abre e fecha o menu.
    if (acao === "quick" && camadas.at(-1)?.tipo === "menu" && !campo) return fechar();
    if (camadas.length > 0 || campo || !estado || estado.pasta_sync === null) return;
    const atual = focus.current() as HTMLElement | null;
    const idFocado = Number(atual?.closest<HTMLElement>("[data-game], [data-game-ctx]")?.dataset.game ?? atual?.closest<HTMLElement>("[data-game-ctx]")?.dataset.gameCtx);
    const jogo = jogos.find((j) => j.id === idFocado) ?? destaque;
    const irPara = (t: Aba, voltando = false) => {
      som.tocar(voltando ? "voltar" : "aba");
      setTela(t);
      window.requestAnimationFrame(() => {
        const alvo = raiz.current?.querySelector("main");
        // Ao voltar de um jogo, o foco cai no próprio jogo.
        const mesmo = voltando && destaque ? alvo?.querySelector(`[data-game="${destaque.id}"]`) : null;
        if (mesmo) focus.focus(mesmo);
        else if (alvo) focus.focusFirst(alvo);
      });
    };
    switch (acao) {
      case "confirmar":
        atual?.click();
        break;
      case "home":
        irPara("inicio");
        break;
      case "library":
        irPara("biblioteca");
        break;
      case "trophies":
        irPara("conquistas");
        break;
      case "back":
        if (atual?.closest(".busca")) {
          // Na busca, voltar limpa o texto; sem texto, sai do campo.
          if (tela === "biblioteca" && busca) setBusca("");
          else focus.focusFirst(raiz.current?.querySelector("main"));
        } else if (tela === "lista" && listaDoJogo && destaque) verJogo(destaque);
        else if (tela === "jogo" || tela === "lista") irPara(origem, true);
        else if (tela !== "inicio") irPara("inicio", true);
        break;
      case "addGame":
        abrir({ tipo: "adicionar" });
        break;
      case "search":
        if (jogos.length > 0) {
          const focar = () => {
            const campo = raiz.current?.querySelector<HTMLInputElement>(".busca input");
            if (campo) focus.focus(campo);
            return !!campo;
          };
          if (!focar()) {
            setTela("biblioteca");
            window.requestAnimationFrame(focar);
          }
        }
        break;
      case "filter": {
        const ordenar = raiz.current?.querySelector<HTMLSelectElement>("[data-libtab='ordem']");
        if (ordenar) {
          focus.focus(ordenar);
          som.tocar("painel");
          setCampo(ordenar);
        }
        break;
      }
      case "quick":
        abrir({ tipo: "menu" });
        break;
      case "help":
        abrir({ tipo: "comandos" });
        break;
      case "settings":
        abrir({ tipo: "config" });
        break;
      case "options":
        if (jogo && tela !== "jogo" && tela !== "lista") verJogo(jogo);
        break;
      case "details":
        if (jogo) abrir({ tipo: "versoes", jogo });
        break;
      case "prevTab":
      case "nextTab": {
        const i = ABAS.findIndex(([id]) => id === telaDaAba);
        irPara(ABAS[(i + (acao === "nextTab" ? 1 : -1) + ABAS.length) % ABAS.length][0]);
        break;
      }
      case "prevPlataforma":
      case "nextPlataforma": {
        if (tela === "inicio" || tela === "biblioteca") {
          const plataformas = plataformasCom(jogos);
          if (plataformas.length === 0) return;
          trocarPlataforma(plataformas[(plataformas.indexOf(plataformaAtual) + (acao === "nextPlataforma" ? 1 : -1) + plataformas.length) % plataformas.length]);
          return true;
        }
        // Nas conquistas, as abas filtram a lista da própria tela.
        const abas = [...(raiz.current?.querySelectorAll<HTMLElement>("main [role=tab]") ?? [])];
        if (abas.length === 0) return;
        const i = abas.findIndex((a) => a.getAttribute("aria-selected") === "true");
        abas[(i + (acao === "nextPlataforma" ? 1 : -1) + abas.length) % abas.length].click();
        window.requestAnimationFrame(() => {
          const lista = raiz.current?.querySelector("[data-lista]");
          if (lista) focus.focusFirst(lista);
        });
        return true;
      }
    }
  };


  if (falha) {
    return (
      <div ref={raiz} className="app tela">
        <main className="vazio">
          <Icone nome="alert" className="vazio-ico" />
          <h1>Não foi possível abrir o app</h1>
          <p role="alert">{falha}</p>
          <button className="btn primario" data-f data-autofocus onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </main>
      </div>
    );
  }

  if (!estado) {
    return (
      <div ref={raiz} className="app tela">
        <p className="carregando" role="status">
          Abrindo…
        </p>
      </div>
    );
  }

  if (semPasta) {
    return (
      <div ref={raiz} className="app tela">
        <Wizard nomePc={estado.nome_pc} onPronto={() => void carregar()} />
      </div>
    );
  }

  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const pendentes = jogos.filter(precisaDeAtencao).length;
  const ocupados = Object.values(cards).filter(Boolean).length;
  const jogando = Object.values(cards).includes("jogando");
  const [icoNuvem, tomNuvem, textoNuvem] = !estado.pasta_sync
    ? ["cloudOff", "warn", "Sem pasta de sincronização"]
    : ocupados
      ? ["cloudSync", "info", jogando ? "Jogo aberto" : "Sincronizando saves"]
      : jogos.length === 0
        ? ["cloudOff", "dim", "Nenhum jogo ainda"]
        : pendentes
          ? ["cloudUp", "warn", pendentes === 1 ? "1 jogo precisa de atenção" : `${pendentes} jogos precisam de atenção`]
          : ["cloudCheck", "ok", "Saves em dia"];
  // Leva ao que resolve: o jogo com problema, a lista deles, a sincronização ou o cadastro do primeiro jogo.
  const abrirNuvem = () => {
    if (jogos.length === 0) return abrir({ tipo: "adicionar" });
    if (!pendentes || ocupados) return abrir({ tipo: "menu", secao: "sincronizacao" });
    if (pendentes === 1) return verJogo(jogos.filter(precisaDeAtencao)[0]);
    setBusca("");
    setPlataforma("todas");
    setFiltro("atencao");
    acoes.current("library");
  };
  const proximoTema = temas && (temas.atual === "claro" ? "escuro" : "claro");
  const g: Record<string, string> = GLYPHS[dispositivo] as Record<string, string>;
  const legenda: [string, string][] =
    camadas.length > 0
      ? [["confirm", "Selecionar"], ["back", "Voltar"]]
      : jogos.length === 0
      ? [["addGame", "Adicionar jogo"]]
      : tela === "inicio"
      ? []
      : tela === "biblioteca" || tela === "conquistas"
      ? [["confirm", "Abrir"], ["back", "Início"]]
      : tela === "lista"
      ? [["back", "Voltar"]]
      : [["confirm", "Selecionar"], ["back", "Voltar"]];
  const temBusca = jogos.length > 0 && (tela === "inicio" || tela === "biblioteca");
  const itensDoMenu: ItemDoMenu[] = [
    { icone: "plus", texto: "Adicionar jogo", tecla: g.addGame, acao: () => trocar({ tipo: "adicionar" }) },
    { icone: "cloudSync", texto: "Sincronização", detalhe: envio.ocupado ? "Sincronizando…" : textoNuvem, secao: "sincronizacao" },
    { icone: "settings", texto: "Configurações", tecla: g.settings, acao: () => trocar({ tipo: "config" }), separar: true },
    ...(proximoTema ? [{ icone: proximoTema === "claro" ? "sun" : "moon", texto: `Mudar para o tema ${proximoTema}`, acao: (origem: Element) => void trocarTema(proximoTema, origem) }] : []),
    { icone: "som", texto: "Som", secao: "som" },
    { icone: imersivo ? "janela" : "telaCheia", texto: imersivo ? "Sair da tela cheia" : "Tela cheia", tecla: g.menu, acao: () => (fecharTodas(), acoes.current("menu")) },
    { icone: "gamepad", texto: "Comandos", tecla: g.help, acao: () => trocar({ tipo: "comandos" }), separar: true },
    { icone: "info", texto: "Sobre", acao: () => trocar({ tipo: "sobre" }) },
    {
      icone: "sair",
      texto: "Sair do app",
      detalhe: ocupados || envio.ocupado ? "Espere o save ser enviado antes de sair." : undefined,
      desligado: ocupados > 0 || envio.ocupado,
      acao: () => void api.sairDoApp().catch((e) => mostrar(textoDoErro(e), "danger")),
      separar: true,
    },
  ];

  return (
    <div ref={raiz} className="app" data-tela={tela} data-busca={temBusca || undefined} data-legenda={legenda.length > 0 || undefined} data-menu={camadas.at(-1)?.tipo === "menu" || undefined} data-input={dispositivo} data-imersivo={imersivo || undefined} style={ambiente} data-descanso={descansando || undefined} data-sem-mouse={(imersivo && semMouse) || undefined}>
      <Fundo jogo={jogoDoFundo} />

      <header className="topbar">
        <Marca />
        <nav className="abas" data-group="abas" aria-label="Telas">
          <Atalho tecla={g.prevTab} direcao="anterior" />
          {ABAS.map(([id, acao, nome, icone]) => (
            <button key={id} className="aba-tela" data-f aria-current={telaDaAba === id ? "page" : undefined} onClick={() => acoes.current(acao)}>
              <Icone nome={icone} />
              <span>{nome}</span>
            </button>
          ))}
          <Atalho tecla={g.nextTab} direcao="proxima" />
        </nav>
        {temBusca && <Busca valor={tela === "biblioteca" ? busca : ""} tecla={g.search} onMudar={buscar} />}
        <div className="topbar-dir" data-group="topbar">
          {atualizacao && (
            <button className="btn-topo" data-f aria-label={`Atualização ${atualizacao.versao} disponível`} title={`A versão ${atualizacao.versao} do app está disponível.`} onClick={() => abrir({ tipo: "sobre" })}>
              <Icone nome="cloudDown" />
              <span>Atualizar</span>
            </button>
          )}
          <button className="btn-topo nuvem" data-f data-tom={tomNuvem} aria-label={textoNuvem} title={textoNuvem} onClick={abrirNuvem}>
            <span className={`tone-${tomNuvem}`}>
              <Icone nome={icoNuvem} />
            </span>
            <span>{textoNuvem}</span>
          </button>
          <button className="btn-topo btn-menu" data-f aria-label="Abrir menu" title="Menu" onClick={() => abrir({ tipo: "menu" })}>
            <Icone nome="menu" />
            <Atalho tecla={g.quick} mudo />
          </button>
          <span className="relogio" aria-hidden="true">
            {hora}
          </span>
        </div>
      </header>

      <main className="conteudo">
        {estado.operacoes_interrompidas.length > 0 && (
          <p className="faixa aviso" role="alert">
            Uma operação não terminou da última vez: {estado.operacoes_interrompidas.join(", ")}. Confira o save desse jogo em “Versões” antes de jogar.
          </p>
        )}
        <AvisosDoApp
          partidas={estado.partidas_interrompidas ?? []}
          nuvem={estado.alerta_nuvem ?? ""}
          jogos={jogos}
          onVer={verJogo}
          onDispensar={() => void api.dispensarPartidas().then(carregar, (err) => mostrar(textoDoErro(err), "danger"))}
        />
        {tela === "inicio" ? (
          <Inicio
            key={String(estado.steamgriddb_configurada)}
            lista={jogosDoInicio(daAba, destaque, ordemInicio, { instalacoes, resumos })}
            todos={jogos}
            estados={cards}
            resumos={resumos}
            destaque={destaque}
            plataforma={plataformaAtual}
            teclas={g}
            onPlataforma={trocarPlataforma}
            ordem={ordemInicio}
            instalacoes={instalacoes}
            onOrdem={(o) => {
              setOrdemInicio(o);
              guardarOrdem("inicio", o);
              // O destaque volta a ser o primeiro da faixa.
              setDestaque(null);
              document.querySelector(".shelf")?.scrollTo({ left: 0 });
            }}
            onDestacar={setDestaque}
            onJogar={(j) => void jogar(j)}
            onParar={parar}
            onEnviar={(j) => void enviar(j)}
            onEscolherSave={(j) => void escolherSave(j)}
            onConquistas={verConquistas}
            onDetalhes={verJogo}
            onAdicionar={() => abrir({ tipo: "adicionar" })}
            onBiblioteca={() => acoes.current("library")}
          />
        ) : tela === "biblioteca" ? (
          <Biblioteca
            key={String(estado.steamgriddb_configurada)}
            jogos={jogos}
            estados={cards}
            resumos={resumos}
            busca={busca}
            plataforma={plataformaAtual}
            teclas={g}
            onPlataforma={trocarPlataforma}
            filtro={filtro}
            ordem={ordem}
            onBusca={setBusca}
            onFiltro={setFiltro}
            onOrdem={(o) => {
              setOrdem(o);
              guardarOrdem("biblioteca", o);
            }}
            instalacoes={instalacoes}
            onAbrir={verJogo}
            onDestacar={setDestaque}
            onAdicionar={() => abrir({ tipo: "adicionar" })}
          />
        ) : tela === "jogo" && destaque ? (
          <Jogo
            key={destaque.id}
            jogo={destaque}
            st={cards[destaque.id]}
            revisao={revisao}
            tecla={g.confirm}
            onVoltar={() => acoes.current("back")}
            onJogar={() => void jogar(destaque)}
            onParar={() => parar(destaque)}
            onEnviar={() => void enviar(destaque)}
            onEscolherSave={() => void escolherSave(destaque)}
            lojaSemVinculo={destaqueSemVinculo?.loja}
            onLigar={async () => {
              if (destaqueSemVinculo) await ligarALoja(destaque, destaqueSemVinculo);
            }}
            onVersoes={(restaurar) => abrir({ tipo: "versoes", jogo: destaque, restaurar })}
            onConquistas={() => verConquistas(destaque)}
            onEditar={() => abrir({ tipo: "editar", jogo: destaque })}
            onRemover={() => abrir({ tipo: "remover", jogo: destaque })}
          />
        ) : tela === "lista" && destaque ? (
          <Conquistas key={destaque.id} jogo={destaque} inicial={conquistaInicial} teclas={g} onVoltar={() => acoes.current("back")} />
        ) : (
          <Trofeus jogos={jogos} resumos={resumos} buscando={buscandoConquistas} teclas={g} onAbrir={verConquistas} onMarcos={() => abrir({ tipo: "conquistas-hub" })} />
        )}
      </main>

      <footer className={`legend${camadas.length > 0 ? " em-dialogo" : ""}`} aria-label="Comandos disponíveis" aria-hidden={camadas.length > 0 || undefined}>
          {legenda
            .filter(([a]) => g[a])
            .map(([a, rotulo]) => (
              <button key={a} className="legend-item" tabIndex={-1} data-som={a === "back" ? "voltar" : undefined} onClick={() => (camadas.length > 0 ? (a === "back" ? voltar() : (focus.current() as HTMLElement | null)?.click()) : acoes.current(a === "confirm" ? "confirmar" : a))}>
                <Atalho tecla={g[a]} />
                <span>{rotulo}</span>
              </button>
            ))}
      </footer>

      {aviso && (
        <div className={`toast ${aviso.tom}`} role={aviso.tom === "danger" ? "alert" : "status"}>
          <span className={`tone-${aviso.tom}`}>
            <Icone nome={aviso.tom === "ok" ? "check" : "alert"} />
          </span>
          <span>{aviso.texto}</span>
        </div>
      )}

      {camadas.map((c, i) => {
        const ultima = i === camadas.length - 1;
        if (!ultima) return null;
        switch (c.tipo) {
          case "adicionar":
            return (
              <AddGame
                key={i}
                catalogoPronto={estado.catalogo_pronto}
                onClose={fechar}
                onAdicionado={() => {
                  fecharTodas();
                  som.tocar("sucesso");
                  void carregar();
                }}
              />
            );
          case "config":
            return <Configuracoes key={i} estado={estado} temas={temas} onTema={(id) => void trocarTema(id)} onClose={fechar} onMudou={carregar} onSobre={() => abrir({ tipo: "sobre" })} />;
          case "sobre":
            return <Sobre key={i} onClose={fechar} />;
          case "conquistas-hub":
            return <ConquistasHub key={i} onClose={fechar} />;
          case "menu":
            return (
              <Menu
                key={i}
                itens={itensDoMenu}
                pc={estado.nome_pc}
                inicial={c.secao}
                conteudo={{
                  sincronizacao: (
                    <Sincronizacao
                      jogos={jogos}
                      estados={cards}
                      envio={envio}
                      alerta={estado.alerta_nuvem ?? ""}
                      onEnviarTudo={() => void enviarTudo()}
                      onAbrir={(j) => {
                        fecharTodas();
                        verJogo(j);
                      }}
                      onClose={fechar}
                    />
                  ),
                  som: <SomConfig />,
                }}
                onClose={fechar}
              />
            );
          case "editar":
            return <EditarJogo key={i} jogo={c.jogo} onClose={fechar} onSaved={() => { fecharTodas(); void carregar(); mostrar(`${c.jogo.name}: alterações salvas.`); }} />;
          case "versoes":
            return <Versoes key={i} jogo={c.jogo} restaurar={c.restaurar} onClose={fechar} />;
          case "remover":
            return (
              <Remover
                key={i}
                jogo={c.jogo}
                onClose={fechar}
                onConfirmar={async () => {
                  fecharTodas();
                  try {
                    await api.removerJogo(c.jogo.id);
                    if (tela === "jogo") setTela(origem);
                    som.tocar("remover");
                    mostrar(`${c.jogo.name} saiu da biblioteca. Os saves continuam onde estavam.`);
                  } catch (err) {
                    mostrar(textoDoErro(err), "danger");
                  }
                  void carregar();
                }}
              />
            );
          case "espera":
            return <EsperaLoja key={i} jogo={c.jogo} st={cards[c.jogo.id]} onClose={fechar} />;
          case "parar":
            return <PararJogo key={i} jogo={c.jogo} onClose={fechar} />;
          case "conflito":
            return (
              <Conflito
                key={i}
                jogo={c.jogo}
                local={c.local}
                nuvem={c.nuvem}
                onClose={fechar}
                onEscolher={(escolha) => {
                  fecharTodas();
                  if (c.semAbrir) void resolver(c.jogo, escolha);
                  else void jogar(c.jogo, { conflito: escolha });
                }}
              />
            );
          case "comandos":
            return <Comandos key={i} dispositivo={dispositivo} onClose={fechar} />;
          case "travado":
            return (
              <Travado
                key={i}
                jogo={c.jogo}
                pc={c.pc}
                onClose={fechar}
                onForcar={() => {
                  fecharTodas();
                  void jogar(c.jogo, { forcar: true });
                }}
              />
            );
          case "semsync":
            return (
              <SemSync
                key={i}
                mensagem={c.mensagem}
                onClose={fechar}
                onSem={() => {
                  fecharTodas();
                  void jogar(c.jogo, { sem_sincronizar: true });
                }}
              />
            );
        }
      })}

      {campo instanceof HTMLSelectElement && <EscolherOpcao lista={campo} onClose={() => setCampo(null)} />}
      {campo instanceof HTMLInputElement && <TecladoNaTela campo={campo} onClose={() => setCampo(null)} />}
      {descansando && <Descanso jogo={destaque} agora={agora} />}
    </div>
  );
}
