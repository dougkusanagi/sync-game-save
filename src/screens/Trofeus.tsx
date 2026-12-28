import type { Game, ResumoConquistas } from "../api";
import { progressoDe, ultimasConquistas } from "../conquistas";
import { haQuanto } from "../format";
import { Icone } from "../Icone";
import { origemDe, Origem } from "../Plataforma";
import { IconeConquista } from "./Conquistas";
import { Arte } from "./Inicio";

type Props = { jogos: Game[]; resumos: Record<number, ResumoConquistas>; buscando: boolean; onAbrir: (j: Game) => void; onMarcos: () => void };

/** Conquistas de todos os jogos: as últimas desbloqueadas e o progresso de cada jogo. */
export function Trofeus({ jogos, resumos, buscando, onAbrir, onMarcos }: Props) {
  const comProgresso = jogos
    .flatMap((jogo) => {
      const p = progressoDe(jogo, resumos[jogo.id]);
      return p ? [{ jogo, p }] : [];
    })
    .sort((a, b) => b.p.pct - a.p.pct || a.jogo.name.localeCompare(b.jogo.name, "pt-BR"));
  const total = comProgresso.reduce((s, x) => s + x.p.feitas, 0);
  const completos = comProgresso.filter((x) => x.p.feitas === x.p.total).length;
  const ultimas = ultimasConquistas(jogos, resumos, 4);
  const daEpic = jogos.filter((j) => origemDe(j) === "epic").length;
  return (
    <div className="lib trofeus">
      <div className="lib-head">
        <h1>Conquistas</h1>
        {total > 0 && (
          <span className="lib-count">
            {total} {total === 1 ? "desbloqueada" : "desbloqueadas"}
            {completos > 0 && ` · ${completos} ${completos === 1 ? "jogo completo" : "jogos completos"}`}
          </span>
        )}
        <button className="btn btn-glass lib-head-acao" data-f onClick={onMarcos}>
          <Icone nome="star" />
          <span>Meu progresso</span>
        </button>
      </div>
      {comProgresso.length === 0 ? (
        <section className="empty" aria-labelledby="sem-trofeus">
          <Icone nome="trophy" className="ico empty-ico" />
          <h2 id="sem-trofeus">{buscando ? "Buscando suas conquistas na Steam…" : "Nenhuma conquista para mostrar"}</h2>
          {!buscando && <p>O app mostra as conquistas que a Steam guarda neste PC. Abra a página do jogo na Steam uma vez para ela baixar as suas.</p>}
        </section>
      ) : (
        <div className="trofeus-corpo">
          {ultimas.length > 0 && (
            <section aria-labelledby="ultimas-titulo">
              <h2 id="ultimas-titulo">Últimas desbloqueadas</h2>
              <ul className="ultimas">
                {ultimas.map(({ jogo, conquista: a }) => (
                  <li key={`${jogo.id}:${a.id}`}>
                    <IconeConquista a={a} />
                    <span>
                      <strong title={a.name}>{a.name}</strong>
                      <small title={jogo.name}>{jogo.name}</small>
                      <small>{haQuanto(a.unlock_time)}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="por-jogo-titulo">
            <h2 id="por-jogo-titulo">Por jogo</h2>
            <ul className="por-jogo" data-group="por-jogo">
              {comProgresso.map(({ jogo, p }, i) => (
                <li key={jogo.id}>
                  <button className="jogo-trofeu" data-f data-game={jogo.id} data-autofocus={i === 0 || undefined} data-completo={p.feitas === p.total || undefined} onClick={() => onAbrir(jogo)}>
                    <span className="jogo-trofeu-capa">
                      <Arte jogo={jogo} tipo="cover" />
                    </span>
                    <span className="jogo-trofeu-texto">
                      <strong>{jogo.name}</strong>
                      <Origem jogo={jogo} />
                      <span className="jogo-trofeu-conta">
                        <span>
                          {p.feitas} de {p.total}
                        </span>
                        <span>{p.feitas === p.total ? "Completo" : `${p.pct}%`}</span>
                      </span>
                      <span className="progresso" aria-hidden="true">
                        <span style={{ width: `${p.pct}%` }} />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {daEpic > 0 && <p className="dica">O app ainda não consegue ler o progresso dos jogos da Epic Games. Por isso, eles não aparecem aqui.</p>}
        </div>
      )}
    </div>
  );
}
