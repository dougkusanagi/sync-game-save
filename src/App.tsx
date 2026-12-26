import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { api, aoMudarEstadoDoJogo, aoMudarPerfil, aoMudarSaves, aoMudarTelaCheia, aoUsarControle, emMock, textoDoErro, verificarAtualizacao, type Atualizacao, type Estado, type Game, type OpcoesJogar, type ResumoLadoConflito, type Temas } from "./api";
import { Icone } from "./Icone";
import { Marca } from "./Marca";
import { useArte } from "./useCapa";
import { GLYPHS } from "./nav/input.js";
import * as focus from "./nav/focus.js";
import { initInput } from "./nav/input.js";
import { voltar } from "./voltar";
import { som } from "./som";
import { precisaDeAtencao, textoDoEnvio, type EstadoCard } from "./estadoSync";
import { acharTema, aplicarTema, revelarTema } from "./temas";
import { AddGame } from "./screens/AddGame";
import { Biblioteca, type FiltroLib, type OrdemLib, type PlataformaLib } from "./screens/Biblioteca";
import { Central } from "./screens/Central";
import { Conquistas } from "./screens/Conquistas";
import { ConquistasHub } from "./screens/ConquistasHub";
import { Conflito, Configuracoes, EditarJogo, Opcoes, PararJogo, Remover, SemSync, Sobre, Travado, Versoes } from "./screens/Dialogos";
import { corDoNome, Inicio, jogosDaSecao, SECOES } from "./screens/Inicio";
import { EscolherOpcao, TecladoNaTela } from "./screens/Entrada";
import { Comandos, Descanso, useDescanso } from "./screens/Imersivo";
import { Wizard } from "./screens/Wizard";

// Os ouvintes de teclado e controle são globais e só podem ser registrados uma vez
// (o React em desenvolvimento executa os efeitos duas vezes).
let entradaIniciada = false;


type Camada =
  | { tipo: "adicionar" }
  | { tipo: "central" }
  | { tipo: "config" }
  | { tipo: "sobre" }
  | { tipo: "conquistas"; jogo: Game }
  | { tipo: "conquistas-hub" }
  | { tipo: "versoes"; jogo: Game }
  | { tipo: "opcoes"; jogo: Game }
  | { tipo: "editar"; jogo: Game }
  | { tipo: "remover"; jogo: Game }
  | { tipo: "parar"; jogo: Game }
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
  const [tela, setTela] = useState<"inicio" | "biblioteca">("inicio");
  const [secao, setSecao] = useState(0);
  // Busca, filtro e ordenação da Biblioteca ficam aqui para continuarem quando
  // o usuário vai ao Início e volta (ou abre e fecha um diálogo).
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroLib>("todos");
  const [plataforma, setPlataforma] = useState<PlataformaLib>("todas");
  const [ordem, setOrdem] = useState<OrdemLib>("nome");
  const [dispositivo, setDispositivo] = useState<"keyboard" | "xbox" | "ps">("keyboard");
  // Sem escolha (ou com a escolhida removida), o destaque é o primeiro jogo da seção do Início.
  const destaque = escolhido ?? jogosDaSecao(secao, jogos)[0] ?? null;
  const heroFundo = useArte(destaque, "hero");
  const capaFundo = useArte(destaque, "header");
  const arteFundo = heroFundo ?? capaFundo;
  const acoes = useRef<(acao: string) => void>(() => {});

  const [imersivo, setImersivo] = useState(false);
  // Sem o mouse, o cursor parado sobre a arte só atrapalha.
  const [semMouse, setSemMouse] = useState(false);
  // Campo que o controle quer preencher: uma lista ou um texto.
  const [campo, setCampo] = useState<HTMLSelectElement | HTMLInputElement | null>(null);
  const emUso = Object.values(cards).some(Boolean);
  const [descansando, acordar] = useDescanso(imersivo && !emUso && camadas.length === 0 && campo === null);
  const acordarRef = useRef(acordar);
  acordarRef.current = acordar;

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
    const t = window.setInterval(() => setAgora(new Date()), 15000);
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
  }, []);
  const fecharTodas = () => setCamadas([]);

  // Foco, teclado e controle.
  useEffect(() => {
    if (!raiz.current || entradaIniciada) return;
    entradaIniciada = true;
    focus.init(raiz.current);
    const tratar = (acao: string, { controle = false }: { controle?: boolean } = {}) => {
      setSemMouse(true);
      // Na tela de descanso, o primeiro botão só acorda o app.
      if (acordarRef.current()) return;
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
    }).then((f) => (tirar = f));
    return () => tirar();
  }, []);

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

  function trocarSecao(n: number) {
    som.tocar("aba");
    setSecao(n);
    const primeiro = jogosDaSecao(n, jogos)[0];
    if (primeiro) setDestaque(primeiro);
    window.requestAnimationFrame(() => {
      const faixa = raiz.current?.querySelector<HTMLElement>(".shelf");
      if (faixa) {
        faixa.scrollLeft = 0;
        focus.focusFirst(faixa);
      }
    });
  }

  function parar(jogo: Game) {
    abrir({ tipo: "parar", jogo });
  }

  // Atalhos de tela (teclado, controle e cliques na legenda). Só valem sem diálogo aberto.
  acoes.current = (acao: string) => {
    if (acao === "menu") {
      void api.definirTelaCheia(!imersivo).catch((err) => mostrar(textoDoErro(err), "danger"));
      return;
    }
    if (camadas.length > 0 || campo || !estado || estado.pasta_sync === null) return;
    const atual = focus.current() as HTMLElement | null;
    const idFocado = Number(atual?.closest<HTMLElement>("[data-game], [data-game-ctx]")?.dataset.game ?? atual?.closest<HTMLElement>("[data-game-ctx]")?.dataset.gameCtx);
    const jogo = jogos.find((j) => j.id === idFocado) ?? destaque;
    const irPara = (t: "inicio" | "biblioteca") => {
      som.tocar(t === "inicio" && tela === "biblioteca" ? "voltar" : "aba");
      setTela(t);
      window.requestAnimationFrame(() => {
        const alvo = raiz.current?.querySelector("main");
        if (alvo) focus.focusFirst(alvo);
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
      case "back":
        if (tela === "biblioteca") irPara("inicio");
        break;
      case "addGame":
        abrir({ tipo: "adicionar" });
        break;
      case "search":
        if (jogos.length > 0) {
          setTela("biblioteca");
          window.requestAnimationFrame(() => {
            const campo = raiz.current?.querySelector<HTMLInputElement>("input[aria-label='Buscar jogo pelo nome']");
            if (campo) focus.focus(campo);
          });
        }
        break;
      case "filter":
        if (tela === "biblioteca") {
          window.requestAnimationFrame(() => {
            const grupo = raiz.current?.querySelector<HTMLElement>("[data-group='lib-tools']");
            if (grupo) {
              const chip = grupo.querySelector<HTMLElement>("[data-libtab='todos']") ?? focus.focusables(grupo)[0];
              if (chip) focus.focus(chip);
            }
          });
        }
        break;
      case "quick":
        abrir({ tipo: "central" });
        break;
      case "help":
        abrir({ tipo: "comandos" });
        break;
      case "settings":
        abrir({ tipo: "config" });
        break;
      case "options":
        if (jogo) abrir({ tipo: "opcoes", jogo });
        break;
      case "details":
        if (jogo) abrir({ tipo: "versoes", jogo });
        break;
      case "prevTab":
      case "nextTab":
        if (tela === "inicio" && jogos.length > 0) {
          trocarSecao((secao + (acao === "nextTab" ? 1 : -1) + SECOES.length) % SECOES.length);
        }
        break;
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
  const estiloFundo = { "--ph": destaque ? corDoNome(destaque.name) : "var(--sgs-accent-default)" } as CSSProperties;
  const pendentes = jogos.filter(precisaDeAtencao).length;
  const ocupados = Object.values(cards).filter(Boolean).length;
  const [icoNuvem, tomNuvem, textoNuvem] = !estado.pasta_sync
    ? ["cloudOff", "warn", "Sem pasta de sincronização"]
    : ocupados
      ? ["cloudSync", "info", "Sincronizando saves"]
      : jogos.length === 0
        ? ["cloudOff", "dim", "Nenhum jogo ainda"]
        : pendentes
          ? ["cloudUp", "warn", pendentes === 1 ? "1 jogo precisa de atenção" : `${pendentes} jogos precisam de atenção`]
          : ["cloudCheck", "ok", "Saves em dia"];
  // Leva ao que resolve: o jogo com problema, a central ou o cadastro do primeiro jogo.
  const abrirNuvem = () => {
    if (jogos.length === 0) return abrir({ tipo: "adicionar" });
    if (!pendentes || ocupados) return abrir({ tipo: "central" });
    setTela("inicio");
    trocarSecao(SECOES.findIndex((s) => s.id === "atencao"));
  };
  const proximoTema = temas && (temas.atual === "claro" ? "escuro" : "claro");
  const g: Record<string, string> = GLYPHS[dispositivo] as Record<string, string>;
  const legenda: [string, string][] =
    camadas.length > 0
      ? [["confirm", "Selecionar"], ["back", "Voltar"]]
      : jogos.length === 0
      ? [["addGame", "Adicionar jogo"]]
      : tela === "inicio"
      ? [["confirm", "Jogar"], ["options", "Opções"], ["details", "Versões"], ["nextTab", "Seção"], ["library", "Biblioteca"], ["quick", "Central"]]
      : [["confirm", "Abrir"], ["options", "Opções"], ["details", "Versões"], ["search", "Buscar"], ["filter", "Filtros"], ["back", "Início"], ["quick", "Central"]];
  const irPara = (t: "inicio" | "biblioteca") => acoes.current(t === "inicio" ? "home" : "library");

  return (
    <div ref={raiz} className="app" data-tela={tela} data-input={dispositivo} data-imersivo={imersivo || undefined} data-descanso={descansando || undefined} data-sem-mouse={(imersivo && semMouse) || undefined}>
      <div className="fundo" aria-hidden="true" style={estiloFundo}>
        <div
          key={arteFundo ?? "sem-arte"}
          className="fundo-arte"
          data-foto={arteFundo ? "" : undefined}
          style={arteFundo ? { backgroundImage: `url("${arteFundo}")` } : undefined}
        />
        <div className="fundo-veu" />
      </div>

      <aside className="rail" aria-label="Navegação principal">
        <div className="rail-top">
          <span className="rail-marca">
            <Marca />
          </span>
        </div>
        <nav className="rail-mid" data-group="rail" aria-label="Telas">
          <button className="rail-btn" data-f aria-label="Início" aria-current={tela === "inicio" ? "page" : undefined} onClick={() => irPara("inicio")}>
            <Icone nome="home" />
            <span className="rail-rotulo">Início</span>
          </button>
          <button className="rail-btn" data-f aria-label="Biblioteca" aria-current={tela === "biblioteca" ? "page" : undefined} onClick={() => irPara("biblioteca")}>
            <Icone nome="library" />
            <span className="rail-rotulo">Biblioteca</span>
          </button>
          <button className="rail-btn" data-f aria-label="Meu progresso" onClick={() => abrir({ tipo: "conquistas-hub" })}>
            <Icone nome="trophy" />
            <span className="rail-rotulo">Meu progresso</span>
          </button>
          <button className="rail-btn" data-f aria-label="Adicionar jogo" onClick={() => abrir({ tipo: "adicionar" })}>
            <Icone nome="plus" />
            <span className="rail-rotulo">Adicionar jogo</span>
          </button>
          <button className="rail-btn" data-f aria-label="Central rápida" onClick={() => abrir({ tipo: "central" })}>
            <Icone nome="bolt" />
            <span className="rail-rotulo">Central rápida</span>
          </button>
        </nav>
        <div className="rail-bottom" data-group="rail-rodape" aria-label="Ajuda e configurações">
          <button className="rail-btn" data-f aria-label="Sobre" onClick={() => abrir({ tipo: "sobre" })}>
            <Icone nome="info" />
            <span className="rail-rotulo">Sobre</span>
          </button>
          <button className="rail-btn" data-f aria-label="Configurações" onClick={() => abrir({ tipo: "config" })}>
            <Icone nome="settings" />
            <span className="rail-rotulo">Configurações</span>
          </button>
        </div>
      </aside>

      <header className="topbar">
        <div className="topbar-esq">
          <span className="relogio" aria-hidden="true">
            {hora}
          </span>
          <button className="nuvem" data-f aria-label={textoNuvem} onClick={abrirNuvem}>
            <span className={`tone-${tomNuvem}`}>
              <Icone nome={icoNuvem} />
            </span>
            <span>{textoNuvem}</span>
          </button>
        </div>
        <div className="topbar-dir" data-group="topbar">
          {proximoTema && (
            <button className="btn fraco btn-redondo" data-f aria-label={`Mudar para o tema ${proximoTema}`} title={`Mudar para o tema ${proximoTema}`} onClick={(e) => void trocarTema(proximoTema, e.currentTarget)}>
              <Icone nome={proximoTema === "claro" ? "sun" : "moon"} />
            </button>
          )}
          <button className="btn fraco btn-redondo" data-f aria-label={imersivo ? "Sair da tela cheia" : "Tela cheia"} title={`${imersivo ? "Sair da tela cheia" : "Tela cheia"} (${g.menu})`} onClick={() => acoes.current("menu")}>
            <Icone nome={imersivo ? "janela" : "telaCheia"} />
          </button>
          {atualizacao && (
            <button
              className="btn fraco btn-pequeno"
              data-f
              aria-label={`Atualização ${atualizacao.versao} disponível`}
              onClick={() => abrir({ tipo: "sobre" })}
              title={`A versão ${atualizacao.versao} do app está disponível.`}
            >
              <Icone nome="cloudDown" />
              <span>Atualização {atualizacao.versao}</span>
            </button>
          )}
          <span className="pc-nome" title="Este computador">
            <Icone nome="monitor" />
            <span>{estado.nome_pc}</span>
          </span>
        </div>
      </header>

      <main className="conteudo">
        {estado.operacoes_interrompidas.length > 0 && (
          <p className="faixa aviso" role="alert">
            Uma operação não terminou da última vez: {estado.operacoes_interrompidas.join(", ")}. Confira o save desse jogo em “Versões” antes de jogar.
          </p>
        )}
        {tela === "inicio" ? (
          <Inicio
            key={String(estado.steamgriddb_configurada)}
            jogos={jogos}
            estados={cards}
            destaque={destaque}
            secao={secao}
            onSecao={trocarSecao}
            onDestacar={setDestaque}
            onJogar={(j) => void jogar(j)}
            onParar={(j) => void parar(j)}
            onEnviar={(j) => void enviar(j)}
            onEscolherSave={(j) => void escolherSave(j)}
            onVersoes={(j) => abrir({ tipo: "versoes", jogo: j })}
            onConquistas={(j) => abrir({ tipo: "conquistas", jogo: j })}
            onOpcoes={(j) => abrir({ tipo: "opcoes", jogo: j })}
            onAdicionar={() => abrir({ tipo: "adicionar" })}
            onBiblioteca={() => irPara("biblioteca")}
          />
        ) : (
          <Biblioteca
            key={String(estado.steamgriddb_configurada)}
            jogos={jogos}
            estados={cards}
            busca={busca}
            plataforma={plataforma}
            onPlataforma={setPlataforma}
            filtro={filtro}
            ordem={ordem}
            onBusca={setBusca}
            onFiltro={setFiltro}
            onOrdem={setOrdem}
            onAbrir={(j) => abrir({ tipo: "opcoes", jogo: j })}
            onDestacar={setDestaque}
            onAdicionar={() => abrir({ tipo: "adicionar" })}
          />
        )}
      </main>

      <footer className={`legend${camadas.length > 0 ? " em-dialogo" : ""}`} aria-label="Comandos disponíveis" aria-hidden={camadas.length > 0 || undefined}>
          {legenda
            .filter(([a]) => g[a])
            .map(([a, rotulo]) => (
              <button key={a} className="legend-item" tabIndex={-1} data-som={a === "back" ? "voltar" : undefined} onClick={() => (camadas.length > 0 ? (a === "back" ? voltar() : (focus.current() as HTMLElement | null)?.click()) : acoes.current(a === "confirm" ? "confirmar" : a))}>
                {a === "nextTab" && g.prevTab && <kbd className="glyph g-prevTab">{g.prevTab}</kbd>}
                <kbd className={`glyph g-${a}${["confirm", "back", "options"].includes(a) && dispositivo !== "keyboard" ? " face" : ""}`}>{g[a]}</kbd>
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
          case "central":
            return <Central key={i} jogos={jogos} estados={cards} onClose={fechar} onMudou={() => void carregar()} />;
          case "config":
            return <Configuracoes key={i} estado={estado} temas={temas} onTema={(id) => void trocarTema(id)} onClose={fechar} onMudou={carregar} onSobre={() => abrir({ tipo: "sobre" })} />;
          case "sobre":
            return <Sobre key={i} onClose={fechar} />;
          case "conquistas":
            return <Conquistas key={i} jogo={c.jogo} onClose={fechar} />;
          case "conquistas-hub":
            return <ConquistasHub key={i} onClose={fechar} />;
          case "opcoes":
            return (
              <Opcoes
                key={i}
                jogo={c.jogo}
                onClose={fechar}
                onJogar={() => {
                  fecharTodas();
                  void jogar(c.jogo);
                }}
                onVersoes={() => abrir({ tipo: "versoes", jogo: c.jogo })}
                onConquistas={() => abrir({ tipo: "conquistas", jogo: c.jogo })}
                onRemover={() => abrir({ tipo: "remover", jogo: c.jogo })}
                onEditar={() => abrir({ tipo: "editar", jogo: c.jogo })}
              />
            );
          case "editar":
            return <EditarJogo key={i} jogo={c.jogo} onClose={fechar} onSaved={() => { fecharTodas(); void carregar(); mostrar(`${c.jogo.name}: alterações salvas.`); }} />;
          case "versoes":
            return <Versoes key={i} jogo={c.jogo} onClose={fechar} />;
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
                    som.tocar("remover");
                    mostrar(`${c.jogo.name} saiu da biblioteca. Os saves continuam onde estavam.`);
                  } catch (err) {
                    mostrar(textoDoErro(err), "danger");
                  }
                  void carregar();
                }}
              />
            );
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
