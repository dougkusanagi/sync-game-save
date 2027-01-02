import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Conquista, Game, ResumoConquistas } from "../api";
import { progressoDe } from "../conquistas";
import { emConflito, esperandoLoja, infoSync, type EstadoCard } from "../estadoSync";
import { duracao, haQuanto } from "../format";
import { NOME_LOJA } from "../lojas";
import { useTomDoLogo } from "../Fundo";
import { Atalho } from "../Atalho";
import { Icone } from "../Icone";
import * as focus from "../nav/focus.js";
import { dadoDaOrdem, ORDENS, tempoDeJogo, ultimaPartida, type Instalacao, type OrdemLib } from "../ordem";
import { NOME_PLATAFORMA, Origem, origemDe, Plataformas, type PlataformaLib } from "../Plataforma";
import { useArte } from "../useCapa";
import { IconeConquista } from "./Conquistas";
import { SeletorOrdem } from "./SeletorOrdem";

export function corDoNome(nome: string): string {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 34%)`;
}

export function iniciais(nome: string): string {
  const palavras = nome.split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w) && w.length > 2);
  const r = palavras
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return r || nome.trim().charAt(0).toUpperCase() || "?";
}

/** Arte do jogo. A cor e as iniciais aparecem na hora e ficam quando não há imagem. */
export function Arte({ jogo, tipo, comNome }: { jogo: Game; tipo: "header" | "cover"; comNome?: boolean }) {
  const src = useArte(jogo, tipo);
  const [pronta, setPronta] = useState<string | null>(null);
  return (
    <span className="arte">
      <span className="ph" style={{ "--ph": corDoNome(jogo.name) } as CSSProperties}>
        <span>{iniciais(jogo.name)}</span>
        {comNome && <small>{jogo.name}</small>}
      </span>
      {src && <img src={src} alt="" decoding="async" loading="lazy" data-pronta={pronta === src || undefined} onLoad={() => setPronta(src)} onError={() => setPronta(null)} />}
    </span>
  );
}

/** Logo do jogo, ou o nome em texto até o logo carregar. */
export function TituloDoJogo({ jogo }: { jogo: Game }) {
  const logo = useArte(jogo, "logo");
  const [pronto, setPronto] = useState<string | null>(null);
  const comLogo = !!logo && pronto === logo;
  const tom = useTomDoLogo(logo);
  return (
    <div className="hero-logo">
      {logo && <img src={logo} alt="" data-tom={tom ?? undefined} hidden={!comLogo} onLoad={() => setPronto(logo)} onError={() => setPronto(null)} />}
      <h1 className={`hero-title${comLogo ? " sr-only" : ""}`}>{jogo.name}</h1>
    </div>
  );
}

/** Uma linha com o essencial: de onde veio, quanto jogou e, se estiver tudo certo, o estado do save. */
export function DadosDoJogo({ jogo, st, extra }: { jogo: Game; st?: EstadoCard; extra?: string | null }) {
  const s = infoSync(jogo, st);
  const ultima = ultimaPartida(jogo);
  return (
    <div className="hero-meta">
      <Origem jogo={jogo} />
      <span>{duracao(tempoDeJogo(jogo))}</span>
      {ultima !== null && <span>Jogado {haQuanto(ultima)}</span>}
      {extra && <span>{extra}</span>}
      {s.tom === "ok" && (
        <span className="hero-ok" role="status" title={s.detalhe}>
          <Icone nome="check" />
          <span>{s.rotulo}</span>
        </span>
      )}
    </div>
  );
}

/** Aparece só quando há algo a saber ou a fazer: envio em andamento, save pendente ou conflito. */
export function EstadoDoSave({ jogo, st, onEnviar, onEscolherSave }: { jogo: Game; st?: EstadoCard; onEnviar: () => void; onEscolherSave: () => void }) {
  const s = infoSync(jogo, st);
  if (s.tom === "ok") return null;
  return (
    <div className="hero-sync" data-tom={s.tom} data-andamento={(st && st !== "jogando") || undefined}>
      <div className="hero-status" role="status">
        <span className={`tone-${s.tom}`}>
          <Icone nome={s.icone} />
        </span>
        <span>
          <strong>{s.rotulo}</strong>
          <span className="hero-status-detail">{s.detalhe}</span>
        </span>
      </div>
      {st ? null : emConflito(jogo) ? (
        <button className="btn fraco btn-pequeno" data-f onClick={onEscolherSave}>
          Escolher save
        </button>
      ) : (
        s.tom === "warn" && (
          <button className="btn fraco btn-pequeno" data-f onClick={onEnviar}>
            Enviar agora
          </button>
        )
      )}
    </div>
  );
}

/** O atalho só aparece quando confirmar abriria mesmo o jogo (ver .btn-play .glyph). */
export function BotaoJogar({ jogo, st, tecla, onJogar, onParar }: { jogo: Game; st?: EstadoCard; tecla: string; onJogar: () => void; onParar: () => void }) {
  if (jogo.loja && esperandoLoja(st))
    return (
      <button className="btn btn-play" data-f onClick={onParar}>
        <Icone nome="clock" />
        <span>Esperando a {NOME_LOJA[jogo.loja.nome]}</span>
      </button>
    );
  return st === "jogando" ? (
    <button className="btn btn-play" data-f onClick={onParar} title="Fecha o jogo e sincroniza o save">
      <Icone nome="stop" />
      <span>Parar jogo</span>
    </button>
  ) : (
    <button className="btn btn-play" data-f disabled={!!st} onClick={onJogar}>
      <Icone nome="play" />
      <span>Jogar</span>
      <Atalho tecla={tecla} mudo />
    </button>
  );
}

type AcoesDoJogo = {
  onJogar: (j: Game) => void;
  onParar: (j: Game) => void;
  onEnviar: (j: Game) => void;
  onEscolherSave: (j: Game) => void;
  onConquistas: (j: Game) => void;
  onDetalhes: (j: Game) => void;
};

function Heroi({ jogo, st, resumo, extra, teclas, ...a }: { jogo: Game; teclas: Record<string, string>; st?: EstadoCard; extra?: string | null; resumo?: ResumoConquistas } & AcoesDoJogo) {
  const p = progressoDe(jogo, resumo);
  return (
    <div className="hero" key={jogo.id} data-game-ctx={jogo.id}>
      <TituloDoJogo jogo={jogo} />
      <DadosDoJogo jogo={jogo} st={st} extra={extra} />
      <EstadoDoSave jogo={jogo} st={st} onEnviar={() => a.onEnviar(jogo)} onEscolherSave={() => a.onEscolherSave(jogo)} />
      <div className="hero-actions" data-group="hero-actions">
        <BotaoJogar jogo={jogo} st={st} tecla={teclas.confirm} onJogar={() => a.onJogar(jogo)} onParar={() => a.onParar(jogo)} />
        <button className="btn btn-glass" data-f onClick={() => a.onDetalhes(jogo)}>
          <span>Detalhes</span>
          <Atalho tecla={teclas.options} mudo />
        </button>
        {p && (
          <button className="btn btn-glass btn-trofeus" data-f aria-label={`Conquistas do jogo: ${p.feitas} de ${p.total}`} title="Conquistas do jogo" onClick={() => a.onConquistas(jogo)}>
            <Icone nome="trophy" />
            <span>
              {p.feitas}
              <small>/{p.total}</small>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

const NO_CARTAO = 4;

function DestaqueConquista({ conquista, rotulo }: { conquista: Conquista; rotulo: string }) {
  return (
    <span className="cartao-trofeus-destaque" title={[conquista.name, conquista.description].filter(Boolean).join(" — ")}>
      <IconeConquista a={conquista} />
      <span>
        <small>{rotulo}</small>
        <strong>{conquista.name}</strong>
        {conquista.description && <span>{conquista.description}</span>}
      </span>
    </span>
  );
}

/** Progresso do jogo em destaque, as últimas desbloqueadas e a que falta com mais chance de sair. */
function CartaoConquistas({ jogo, resumo, onVer }: { jogo: Game; resumo?: ResumoConquistas; onVer: () => void }) {
  const p = progressoDe(jogo, resumo);
  if (!p || !resumo) return null;
  const { proxima } = resumo;
  const ultimas = resumo.recentes.slice(0, NO_CARTAO);
  const unica = p.feitas === 1 ? ultimas[0] : undefined;
  const completo = p.feitas === p.total;
  return (
    <button key={jogo.id} className="cartao-trofeus" data-f data-completo={completo || undefined} aria-label={`Conquistas do jogo: ${p.feitas} de ${p.total}${unica ? `. Desbloqueada: ${unica.name}. ${unica.description || ""}` : ""}${proxima ? `. Próxima: ${proxima.name}` : ""}`} onClick={onVer}>
      <span className="cartao-trofeus-topo">
        <Icone nome="trophy" />
        <strong>Conquistas</strong>
        <span>
          {p.feitas} de {p.total}
        </span>
      </span>
      <span className="progresso" aria-hidden="true">
        <span style={{ width: `${p.pct}%` }} />
      </span>
      {unica ? (
        <DestaqueConquista conquista={unica} rotulo={unica.unlock_time ? `Desbloqueada ${haQuanto(unica.unlock_time)}` : "Desbloqueada"} />
      ) : ultimas.length > 0 && (
        <span className="cartao-trofeus-ultimas">
          {ultimas.map((a) => (
            <span key={a.id} title={`${a.name}, ${haQuanto(a.unlock_time)}`}>
              <IconeConquista a={a} />
            </span>
          ))}
          {p.feitas > ultimas.length && <small>+{p.feitas - ultimas.length}</small>}
        </span>
      )}
      {completo ? (
        <span className="cartao-trofeus-destaque">Você desbloqueou todas.</span>
      ) : (
        proxima && (
          <DestaqueConquista conquista={proxima} rotulo={proxima.percent === null ? "Próxima" : `Próxima · ${Math.round(proxima.percent)}% dos jogadores têm`} />
        )
      )}
    </button>
  );
}

const Capa = memo(function Capa({ jogo, st, ativa, onDestacar, onJogar }: { jogo: Game; st?: EstadoCard; ativa: boolean; onDestacar: (j: Game) => void; onJogar: (j: Game) => void }) {
  const s = infoSync(jogo, st);
  // Com o mouse ou o toque, o primeiro clique escolhe o jogo e o segundo abre. No teclado e no controle, o foco já escolhe.
  const ponteiro = useRef<{ ativa: boolean } | null>(null);
  return (
    <button
      className="cap"
      data-f
      data-game={jogo.id}
      data-autofocus={ativa || undefined}
      aria-current={ativa || undefined}
      aria-label={`${jogo.name}. ${s.rotulo}. ${NOME_PLATAFORMA[origemDe(jogo)]}`}
      title={ativa ? `Jogar ${jogo.name}` : jogo.name}
      onPointerDown={() => (ponteiro.current = { ativa })}
      onFocus={() => {
        if (!ponteiro.current && !focus.peloMouse()) onDestacar(jogo);
      }}
      onClick={() => {
        const jaAtiva = ponteiro.current?.ativa ?? ativa;
        ponteiro.current = null;
        if (jaAtiva) onJogar(jogo);
        else onDestacar(jogo);
      }}
    >
      <Arte jogo={jogo} tipo="cover" comNome />
      {(s.tom === "warn" || s.tom === "danger") && (
        <span className={`cap-flag tone-${s.tom}`}>
          <Icone nome={s.icone} />
        </span>
      )}
    </button>
  );
});

type Props = AcoesDoJogo & {
  /** Jogos da plataforma escolhida. */
  lista: Game[];
  todos: Game[];
  ordem: OrdemLib;
  instalacoes: Record<number, Instalacao>;
  onOrdem: (o: OrdemLib) => void;
  estados: Record<number, EstadoCard>;
  resumos: Record<number, ResumoConquistas>;
  destaque: Game | null;
  plataforma: PlataformaLib;
  teclas: Record<string, string>;
  onPlataforma: (p: PlataformaLib) => void;
  onDestacar: (j: Game) => void;
  onAdicionar: () => void;
  onBiblioteca: () => void;
};

export function Inicio({ lista, todos, estados, resumos, destaque, plataforma, teclas, ordem, instalacoes, onOrdem, onPlataforma, onDestacar, onAdicionar, onBiblioteca, ...acoes }: Props) {
  const faixa = useRef<HTMLDivElement>(null);
  // Funções fixas: ao trocar o destaque, só as duas capas que mudam são redesenhadas.
  const atuais = useRef({ onDestacar, onJogar: acoes.onJogar });
  atuais.current = { onDestacar, onJogar: acoes.onJogar };
  const destacar = useCallback((j: Game) => atuais.current.onDestacar(j), []);
  const jogar = useCallback((j: Game) => atuais.current.onJogar(j), []);

  // Rolagem vertical do mouse anda pela faixa.
  useEffect(() => {
    const el = faixa.current;
    if (!el) return;
    const rolar = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", rolar, { passive: false });
    return () => el.removeEventListener("wheel", rolar);
  }, [todos.length === 0]);

  if (!destaque)
    return (
      <div className="home">
        <div className="hero">
          <div className="hero-logo">
            <h1 className="hero-title">Sua biblioteca está vazia</h1>
          </div>
          <p className="hero-desc">Adicione um jogo para abrir pelo app e manter o save sincronizado com a sua pasta da nuvem.</p>
          <div className="hero-actions" data-group="hero-actions">
            <button className="btn btn-play" data-f data-autofocus onClick={onAdicionar}>
              <Icone nome="plus" />
              <span>Adicionar jogo</span>
            </button>
          </div>
        </div>
      </div>
    );

  // O tempo e a última partida já aparecem no destaque; o tamanho e a instalação, só quando ordenam a faixa.
  const dado = ordem === "tamanho" || ordem === "instalados" ? dadoDaOrdem(destaque, ordem, { instalacoes }) : null;
  const extra = dado && ordem === "instalados" ? `Instalado ${dado}` : dado;

  return (
    <div className="home">
      <div className="home-topo">
        <Heroi jogo={destaque} st={estados[destaque.id]} resumo={resumos[destaque.id]} extra={extra} teclas={teclas} {...acoes} />
        <CartaoConquistas jogo={destaque} resumo={resumos[destaque.id]} onVer={() => acoes.onConquistas(destaque)} />
      </div>
      <div className="shelf-head" data-linha>
        <h2 className="sr-only">Jogos: {ORDENS.find(([o]) => o === ordem)?.[1]}</h2>
        <Plataformas jogos={todos} valor={plataforma} onMudar={onPlataforma} teclas={teclas} />
        {todos.length > 1 && <SeletorOrdem tecla={teclas.filter} ordem={ordem} onOrdem={onOrdem} />}
      </div>
      <div className="shelf" ref={faixa} data-scroll="x" data-group="shelf">
        {lista.map((j) => (
          <Capa key={j.id} jogo={j} st={estados[j.id]} ativa={j.id === destaque.id} onDestacar={destacar} onJogar={jogar} />
        ))}
        <button className="cap cap-tile" data-f onClick={onBiblioteca}>
          <Icone nome="library" />
          <span>Ver todos</span>
        </button>
      </div>
    </div>
  );
}
