import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Game } from "../api";
import { emConflito, infoSync, precisaDeAtencao, type EstadoCard } from "../estadoSync";
import { duracao, haQuanto } from "../format";
import { Icone } from "../Icone";
import { useArte } from "../useCapa";

export function corDoNome(nome: string): string {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 42%)`;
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
export function Arte({ jogo, tipo }: { jogo: Game; tipo: "header" | "cover" }) {
  const src = useArte(jogo, tipo);
  const [pronta, setPronta] = useState<string | null>(null);
  return (
    <span className="arte">
      <span className="ph" style={{ "--ph": corDoNome(jogo.name) } as CSSProperties}>
        <span>{iniciais(jogo.name)}</span>
      </span>
      {src && <img src={src} alt="" decoding="async" data-pronta={pronta === src || undefined} onLoad={() => setPronta(src)} onError={() => setPronta(null)} />}
    </span>
  );
}

export const SECOES = [
  { id: "recentes", titulo: "Jogados recentemente", vazio: "Nenhum jogo foi aberto pelo app ainda." },
  { id: "adicionados", titulo: "Adicionados", vazio: "" },
  { id: "atencao", titulo: "Precisam de atenção", vazio: "Tudo certo: todos os jogos têm o save sincronizado." },
] as const;

export function jogosDaSecao(secao: number, jogos: Game[]): Game[] {
  const id = SECOES[secao].id;
  if (id === "adicionados") return [...jogos].sort((a, b) => b.id - a.id);
  if (id === "atencao") return jogos.filter(precisaDeAtencao);
  return [...jogos].sort((a, b) => (b.last_played_at ?? -1) - (a.last_played_at ?? -1) || b.id - a.id);
}

function Heroi({
  jogo,
  st,
  onJogar,
  onParar,
  onEnviar,
  onEscolherSave,
  onVersoes,
  onConquistas,
  onOpcoes,
  onAdicionar,
}: {
  jogo: Game | null;
  st?: EstadoCard;
  onJogar: () => void;
  onParar: () => void;
  onEnviar: () => void;
  onEscolherSave: () => void;
  onVersoes: () => void;
  onConquistas: () => void;
  onOpcoes: () => void;
  onAdicionar: () => void;
}) {
  const logo = useArte(jogo, "logo");
  const [logoPronto, setLogoPronto] = useState<string | null>(null);

  if (!jogo) {
    return (
      <div className="hero" key="vazio">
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
    );
  }

  const s = infoSync(jogo, st);
  // O nome em texto fica até o logo carregar de fato.
  const comLogo = !!logo && logoPronto === logo;
  return (
    <div className="hero" key={jogo.id} data-game-ctx={jogo.id}>
      <div className="hero-logo">
        {logo && <img src={logo} alt="" hidden={!comLogo} onLoad={() => setLogoPronto(logo)} onError={() => setLogoPronto(null)} />}
        <h1 className={`hero-title${comLogo ? " sr-only" : ""}`}>{jogo.name}</h1>
      </div>
      <div className="hero-meta">
        <span className="meta-ico" title="Tempo de jogo">
          <Icone nome="clock" />
        </span>
        <span>{duracao(jogo.playtime_secs)}</span>
        {jogo.last_played_at !== null && (
          <>
            <span className="dot">•</span>
            <span>Jogado {haQuanto(jogo.last_played_at)}</span>
          </>
        )}
      </div>
      <div className="hero-actions" data-group="hero-actions">
        {st === "jogando" ? (
          <button className="btn btn-play" data-f onClick={onParar} title="Fecha o jogo e sincroniza o save">
            <Icone nome="stop" />
            <span>Parar jogo</span>
          </button>
        ) : (
          <button className="btn btn-play" data-f disabled={!!st} onClick={onJogar}>
            <Icone nome="play" />
            <span>Jogar</span>
          </button>
        )}
        <button className="btn btn-glass" data-f disabled={!!st} onClick={onVersoes}>
          <Icone nome="history" />
          <span>Versões</span>
        </button>
        <button className="btn btn-glass" data-f disabled={!!st} onClick={onConquistas}>
          <Icone nome="trophy" />
          <span>Conquistas</span>
        </button>
        <button className="btn btn-glass btn-icon" data-f disabled={!!st} onClick={onOpcoes} aria-label="Mais opções" title="Mais opções">
          <Icone nome="more" />
        </button>
      </div>
      <div className="hero-sync">
        <div className="hero-status" role="status">
          <span className={`tone-${s.tom}`}>
            <Icone nome={s.icone} />
          </span>
          <strong className={`tone-${s.tom}`}>{s.rotulo}</strong>
          <span className="hero-status-detail">{s.detalhe}</span>
        </div>
        {!st && emConflito(jogo) ? (
          <button className="btn fraco btn-pequeno" data-f onClick={onEscolherSave}>
            <Icone nome="history" />
            <span>Escolher save</span>
          </button>
        ) : s.tom === "warn" && (
          <button className="btn fraco btn-pequeno" data-f onClick={onEnviar}>
            <Icone nome="cloudUp" />
            <span>Enviar agora</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Capsula({ jogo, st, autofoco, onFoco, onAbrir }: { jogo: Game; st?: EstadoCard; autofoco?: boolean; onFoco: () => void; onAbrir: () => void }) {
  const s = infoSync(jogo, st);
  const alerta = s.tom === "warn" || s.tom === "danger";
  return (
    <button
      className="cap"
      data-f
      data-game={jogo.id}
      data-autofocus={autofoco || undefined}
      aria-label={`${jogo.name}. ${s.rotulo}`}
      title={jogo.name}
      onFocus={onFoco}
      onMouseEnter={onFoco}
      onClick={onAbrir}
    >
      <span className="cap-art">
        <Arte jogo={jogo} tipo="header" />
      </span>
      {alerta && (
        <span className={`cap-flag tone-${s.tom}`}>
          <Icone nome={s.icone} />
        </span>
      )}
      <span className="cap-bar">
        <span className="cap-name">{jogo.name}</span>
        <span className={`cap-sync tone-${s.tom}`}>
          <Icone nome={s.icone} />
        </span>
      </span>
    </button>
  );
}

type Props = {
  jogos: Game[];
  estados: Record<number, EstadoCard>;
  destaque: Game | null;
  secao: number;
  onSecao: (i: number) => void;
  onDestacar: (j: Game) => void;
  onJogar: (j: Game) => void;
  onParar: (j: Game) => void;
  onEnviar: (j: Game) => void;
  onEscolherSave: (j: Game) => void;
  onVersoes: (j: Game) => void;
  onConquistas: (j: Game) => void;
  onOpcoes: (j: Game) => void;
  onAdicionar: () => void;
  onBiblioteca: () => void;
};

export function Inicio({ jogos, estados, destaque, secao, onSecao, onDestacar, onJogar, onParar, onEnviar, onEscolherSave, onVersoes, onConquistas, onOpcoes, onAdicionar, onBiblioteca }: Props) {
  const faixa = useRef<HTMLDivElement>(null);
  const lista = jogosDaSecao(secao, jogos);
  const sec = SECOES[secao];
  const pendentes = jogos.filter(precisaDeAtencao).length;

  // Rolagem vertical do mouse anda pela faixa.
  useEffect(() => {
    const el = faixa.current;
    if (!el) return;
    const rolar = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", rolar, { passive: false });
    return () => el.removeEventListener("wheel", rolar);
  }, []);

  return (
    <div className="home">
      <Heroi
        jogo={destaque}
        st={destaque ? estados[destaque.id] : undefined}
        onJogar={() => destaque && onJogar(destaque)}
        onParar={() => destaque && onParar(destaque)}
        onEnviar={() => destaque && onEnviar(destaque)}
        onEscolherSave={() => destaque && onEscolherSave(destaque)}
        onVersoes={() => destaque && onVersoes(destaque)}
        onConquistas={() => destaque && onConquistas(destaque)}
        onOpcoes={() => destaque && onOpcoes(destaque)}
        onAdicionar={onAdicionar}
      />
      {jogos.length > 0 && (
        <>
          <div className="shelf-head">
            <h2 className="sr-only">{sec.titulo}</h2>
            <div className="shelf-tabs" role="tablist" aria-label="Seções do início">
              {SECOES.map((s, i) => (
                <button key={s.id} className="shelf-tab" role="tab" aria-selected={i === secao} tabIndex={-1} onClick={() => onSecao(i)}>
                  {s.titulo}
                  {s.id === "atencao" && pendentes > 0 && <span className="contador">{pendentes}</span>}
                </button>
              ))}
            </div>
          </div>
          <div className="shelf" ref={faixa} data-scroll="x" data-group="shelf">
            {lista.length === 0 && (
              <div className="shelf-empty" data-f tabIndex={0}>
                <Icone nome="check" />
                <span>{sec.vazio}</span>
              </div>
            )}
            {lista.map((j, i) => (
              <Capsula
                key={j.id}
                jogo={j}
                st={estados[j.id]}
                autofoco={i === 0}
                onFoco={() => onDestacar(j)}
                onAbrir={() => onJogar(j)}
              />
            ))}
            <button className="cap cap-tile" data-f onClick={onBiblioteca}>
              <span className="cap-art">
                <Icone nome="library" />
              </span>
              <span className="cap-bar">
                <span className="cap-name">Ver biblioteca</span>
              </span>
            </button>
            <button className="cap cap-tile" data-f onClick={onAdicionar}>
              <span className="cap-art">
                <Icone nome="plus" />
              </span>
              <span className="cap-bar">
                <span className="cap-name">Adicionar jogo</span>
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
