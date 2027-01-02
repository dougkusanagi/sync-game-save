import { useEffect, useState } from "react";
import { api, textoDoErro, type Conquistas, type Game, type Loja, type VersaoSave } from "../api";
import { progressoDe } from "../conquistas";
import type { EstadoCard } from "../estadoSync";
import { duracao, haQuanto, quandoLegivel, versaoLegivel } from "../format";
import { Icone } from "../Icone";
import { NOME_LOJA } from "../lojas";
import { NOME_PLATAFORMA, origemDe } from "../Plataforma";
import { pontosDaLinha } from "../versoes";
import { IconeConquista } from "./Conquistas";
import { BotaoJogar, DadosDoJogo, EstadoDoSave, TituloDoJogo } from "./Inicio";

type Props = {
  jogo: Game;
  st?: EstadoCard;
  /** Muda quando as versões podem ter mudado, como depois de restaurar. */
  revisao: number;
  /** A loja que instalou este jogo, se ele ainda não estiver ligado a ela. */
  lojaSemVinculo?: Loja["nome"];
  onLigar: () => Promise<void>;
  /** Atalho de confirmar no dispositivo em uso. */
  tecla: string;
  onVoltar: () => void;
  onJogar: () => void;
  onParar: () => void;
  onEnviar: () => void;
  onEscolherSave: () => void;
  onVersoes: (restaurar?: string) => void;
  onConquistas: () => void;
  onEditar: () => void;
  onRemover: () => void;
};

function LinhaDoTempo({ jogo, revisao, ocupado, onVersoes }: { jogo: Game; revisao: number; ocupado: boolean; onVersoes: (restaurar?: string) => void }) {
  const [lista, setLista] = useState<VersaoSave[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    api.versoes(jogo.id).then(
      (v) => vivo && (setLista(v), setErro(null)),
      (e) => vivo && setErro(textoDoErro(e)),
    );
    return () => {
      vivo = false;
    };
  }, [jogo.id, jogo.last_sync_at, revisao]);

  if (erro) return <p className="erro" role="alert">{erro}</p>;
  if (!lista) return <p className="dica" role="status">Carregando versões…</p>;
  if (lista.length === 0) return <p className="dica">As versões do save aparecem aqui depois da primeira partida.</p>;
  return (
    <ol className="pontos" data-group="pontos">
      {pontosDaLinha(lista).map((v) => {
        const { pc } = versaoLegivel(v.id);
        const quando = quandoLegivel(Number(v.id.split("_")[0]) || null);
        return (
          <li key={v.id}>
            <button className="ponto" data-f data-atual={v.igual_local || undefined} disabled={ocupado} onClick={() => onVersoes(v.igual_local ? undefined : v.id)}>
              <strong>{v.nome || quando}</strong>
              <small>{v.igual_local ? "Save deste PC" : v.nome ? quando : `De ${pc}`}</small>
              {!!v.tempo_secs && <small>{duracao(v.tempo_secs)} de jogo</small>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ConquistasDoJogo({ jogo, onVer }: { jogo: Game; onVer: () => void }) {
  const [dados, setDados] = useState<Conquistas | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setDados(null);
    setErro(null);
    api.conquistas(jogo.id).then(
      (c) => vivo && setDados(c),
      (e) => vivo && setErro(textoDoErro(e)),
    );
    return () => {
      vivo = false;
    };
  }, [jogo.id]);

  if (erro) return <p className="dica" role="status">{erro}</p>;
  if (!dados) return <p className="dica" role="status">Buscando as conquistas na Steam…</p>;
  const { summary, set } = dados;
  const p = progressoDe(jogo, { ...summary, progress_known: set.progress_known });
  const botao = (
    <button className="btn btn-glass btn-pequeno" data-f onClick={onVer}>
      <Icone nome="trophy" />
      <span>Ver todas</span>
    </button>
  );
  if (!p)
    return (
      <>
        <p className="dica">
          {origemDe(jogo) === "epic"
            ? `O app ainda não consegue ler o seu progresso na Epic Games. A versão da Steam tem ${summary.total} conquistas.`
            : `Este jogo tem ${summary.total} conquistas na Steam, mas o app não encontrou o seu progresso nele.`}
        </p>
        {botao}
      </>
    );
  const ultimas = set.achievements.filter((a) => a.unlocked).sort((a, b) => (b.unlock_time ?? 0) - (a.unlock_time ?? 0)).slice(0, 3);
  return (
    <>
      <div className="placar">
        <strong>{p.feitas}</strong>
        <span>de {p.total}</span>
        <span className="placar-pct">{p.feitas === p.total ? "Jogo completo" : `${p.pct}%`}</span>
      </div>
      <span className="progresso" aria-hidden="true">
        <span style={{ width: `${p.pct}%` }} />
      </span>
      {ultimas.length > 0 && (
        <ul className="ultimas ultimas-jogo" aria-label="Últimas desbloqueadas">
          {ultimas.map((a) => (
            <li key={a.id}>
              <IconeConquista a={a} />
              <span>
                <strong title={a.name}>{a.name}</strong>
                {a.unlock_time !== null && <small>{haQuanto(a.unlock_time)}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {botao}
    </>
  );
}

function LigarALoja({ loja, ocupado, onLigar }: { loja: Loja["nome"]; ocupado: boolean; onLigar: () => Promise<void> }) {
  const [ligando, setLigando] = useState(false);
  const nome = NOME_LOJA[loja];
  return (
    <div className="faixa com-acoes" role="group" aria-label={`Ligar à ${nome}`}>
      <p>
        <strong>Este jogo foi instalado pela {nome}.</strong> Hoje ele abre direto pelo arquivo. Ligado à loja, ele abre por ela.
      </p>
      <button
        className="btn btn-pequeno"
        data-f
        disabled={ocupado || ligando}
        onClick={() => {
          setLigando(true);
          void onLigar().finally(() => setLigando(false));
        }}
      >
        {ligando ? "Ligando…" : `Ligar à ${nome}`}
      </button>
    </div>
  );
}

/** Tudo sobre um jogo numa tela só: jogar, voltar o save no tempo, conquistas e ajustes. */
export function Jogo({ jogo, st, revisao, lojaSemVinculo, onLigar, tecla, onVoltar, onJogar, onParar, onEnviar, onEscolherSave, onVersoes, onConquistas, onEditar, onRemover }: Props) {
  const origem = origemDe(jogo);
  return (
    <div className="pagina-jogo" data-game-ctx={jogo.id}>
      <button className="voltar" data-f data-som="voltar" onClick={onVoltar}>
        <Icone nome="voltar" />
        <span>Voltar</span>
      </button>
      <header className="jogo-cab hero">
        <div className="jogo-cab-texto">
          <TituloDoJogo jogo={jogo} />
          <DadosDoJogo jogo={jogo} st={st} />
          <EstadoDoSave jogo={jogo} st={st} onEnviar={onEnviar} onEscolherSave={onEscolherSave} />
        </div>
        <BotaoJogar jogo={jogo} st={st} tecla={tecla} onJogar={onJogar} onParar={onParar} />
      </header>
      {lojaSemVinculo && <LigarALoja loja={lojaSemVinculo} ocupado={!!st} onLigar={onLigar} />}

      <section aria-labelledby="linha-titulo">
        <h2 id="linha-titulo">Volte a qualquer ponto</h2>
        <LinhaDoTempo jogo={jogo} revisao={revisao} ocupado={!!st} onVersoes={onVersoes} />
      </section>

      <div className="jogo-duas">
        <section aria-labelledby="conquistas-titulo">
          <h2 id="conquistas-titulo">Conquistas</h2>
          <ConquistasDoJogo jogo={jogo} onVer={onConquistas} />
        </section>
        <section aria-labelledby="ajustes-titulo" data-group="ajustes">
          <h2 id="ajustes-titulo">Ajustes</h2>
          <ul className="menu-lista">
            {(
              [
                ["history", "Todas as versões", () => onVersoes()],
                ["edit", "Editar jogo", onEditar],
                ["trash", "Remover da biblioteca", onRemover],
              ] as const
            ).map(([icone, texto, acao]) => (
              <li key={texto}>
                <button className="menu-item" data-f disabled={!!st} onClick={acao}>
                  <Icone nome={icone} />
                  <span>{texto}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="dica">{origem === "pasta" ? "Adicionado direto da pasta do jogo." : `O jogo abre pela ${NOME_PLATAFORMA[origem]}.`}</p>
        </section>
      </div>
    </div>
  );
}
