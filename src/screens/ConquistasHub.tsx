import { useEffect, useId, useState } from "react";
import { Dialog } from "../Dialog";
import { Icone } from "../Icone";
import { api, textoDoErro, type ConquistasHub as Dados, type MarcoHub } from "../api";

function quantidade(n: number, unidade: string): string {
  if (unidade === "h") return `${n} h`;
  if (unidade === "jogo" || unidade === "jogos") return `${n} ${n === 1 ? "jogo" : "jogos"}`;
  if (unidade === "syncs") return `${n} ${n === 1 ? "sincronização" : "sincronizações"}`;
  return `${n} ${unidade}`;
}

function Marco({ marco }: { marco: MarcoHub }) {
  const pct = marco.alvo === 0 ? 0 : Math.round((marco.progresso * 100) / marco.alvo);
  const id = useId();
  return (
    <li>
      <div className="conquista" data-f tabIndex={-1} role="group" aria-labelledby={id} aria-describedby={`${id}-texto ${id}-dados`} data-bloqueada={!marco.desbloqueada || undefined}>
        <span className="conquista-icone" data-nivel={marco.nivel} data-bloqueada={!marco.desbloqueada || undefined} aria-hidden="true">
          <Icone nome={marco.desbloqueada ? "star" : "lock"} />
        </span>
        <span className="conquista-texto">
          <strong id={id}>{marco.nome}</strong>
          <span id={`${id}-texto`}>{marco.descricao}</span>
          {!marco.desbloqueada && (
            <span className="progresso" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </span>
          )}
          <small id={`${id}-dados`}>
            <span>{marco.desbloqueada ? "Concluído" : `${marco.progresso} de ${quantidade(marco.alvo, marco.unidade)}`}</span>
            <span className="marco-nivel">{marco.nivel}</span>
          </small>
        </span>
      </div>
    </li>
  );
}

/** Marcos de uso do HUB, iguais para qualquer jogo. */
export function ConquistasHub({ onClose }: { onClose: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    setErro(null);
    try {
      setDados(await api.conquistasHub());
    } catch (e) {
      setErro(textoDoErro(e));
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  return (
    <Dialog titulo="Meu progresso" onClose={onClose} focoKey={dados?.desbloqueadas ?? -1} largo>
      {!dados && !erro && <p role="status">Somando o seu progresso…</p>}
      {erro && (
        <div className="coluna">
          <p className="erro" role="alert">
            {erro}
          </p>
          <div className="acoes">
            <button className="btn" data-f onClick={() => void carregar()}>
              Tentar de novo
            </button>
          </div>
        </div>
      )}
      {dados && (
        <>
          <h3>
            {dados.desbloqueadas} de {dados.total} marcos
          </h3>
          <p className="dica">Os marcos valem para todos os jogos da biblioteca e não podem ser perdidos.</p>

          <dl className="stats-hub">
            <div>
              <dt>Horas jogadas</dt>
              <dd>{dados.horas} h</dd>
            </div>
            <div>
              <dt>Jogos na biblioteca</dt>
              <dd>{dados.jogos}</dd>
            </div>
            <div>
              <dt>Sequência atual</dt>
              <dd>
                {dados.sequencia_atual} <small>melhor: {dados.melhor_sequencia}</small>
              </dd>
            </div>
            <div>
              <dt>Jogos completos</dt>
              <dd>{dados.jogos_completos}</dd>
            </div>
          </dl>

          <ul className="conquistas-lista" aria-label="Marcos do HUB">
            {dados.conquistas.map((m) => (
              <Marco key={m.id} marco={m} />
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
