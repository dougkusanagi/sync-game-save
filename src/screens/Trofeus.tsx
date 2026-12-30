import { useState } from "react";
import type { Game, ResumoConquistas } from "../api";
import { progressoDe, ultimasConquistas } from "../conquistas";
import { haQuanto } from "../format";
import { Icone } from "../Icone";
import { Abas, origemDe } from "../Plataforma";
import { IconeConquista } from "./Conquistas";
import { Arte } from "./Inicio";

type Props = {
  jogos: Game[];
  resumos: Record<number, ResumoConquistas>;
  buscando: boolean;
  teclas: Record<string, string>;
  onAbrir: (j: Game, conquista?: string) => void;
  onMarcos: () => void;
};

type Grupo = "todos" | "andamento" | "completos";

/** Conquistas de todos os jogos: as últimas desbloqueadas e o progresso de cada jogo. */
export function Trofeus({ jogos, resumos, buscando, teclas, onAbrir, onMarcos }: Props) {
  const [grupo, setGrupo] = useState<Grupo>("todos");
  const comProgresso = jogos
    .flatMap((jogo) => {
      const p = progressoDe(jogo, resumos[jogo.id]);
      return p ? [{ jogo, p }] : [];
    })
    .sort((a, b) => b.p.pct - a.p.pct || a.jogo.name.localeCompare(b.jogo.name, "pt-BR"));
  const total = comProgresso.reduce((s, x) => s + x.p.feitas, 0);
  const completos = comProgresso.filter((x) => x.p.feitas === x.p.total);
  const andamento = comProgresso.filter((x) => x.p.feitas > 0 && x.p.feitas < x.p.total);
  const grupos = { todos: comProgresso, andamento, completos };
  // O grupo escolhido pode ter ficado vazio.
  const atual = grupos[grupo].length > 0 ? grupo : "todos";
  const ultimas = ultimasConquistas(jogos, resumos, 4);
  const daEpic = jogos.some((j) => origemDe(j) === "epic");
  return (
    <div className="lib trofeus">
      <div className="lib-head" data-linha>
        <h1>Conquistas</h1>
        {total > 0 && (
          <span className="lib-count">
            {total} {total === 1 ? "desbloqueada" : "desbloqueadas"}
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
              <ul className="ultimas" data-group="ultimas">
                {ultimas.map(({ jogo, conquista: a }, i) => (
                  <li key={`${jogo.id}:${a.id}`}>
                    <button className="ultima" data-f data-autofocus={i === 0 || undefined} title={a.name} onClick={() => onAbrir(jogo, a.id)}>
                      <IconeConquista a={a} />
                      <span>
                        <strong>{a.name}</strong>
                        <small>{jogo.name}</small>
                        <small>{haQuanto(a.unlock_time)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="por-jogo-titulo">
            <h2 id="por-jogo-titulo" className={completos.length > 0 && andamento.length > 0 ? "sr-only" : undefined}>
              Por jogo
            </h2>
            {completos.length > 0 && andamento.length > 0 && (
              <Abas<Grupo>
                rotulo="Progresso"
                abas={[
                  { id: "todos", nome: "Todos", total: comProgresso.length },
                  { id: "andamento", nome: "Em andamento", total: andamento.length },
                  { id: "completos", nome: "Completos", total: completos.length },
                ]}
                valor={atual}
                onMudar={setGrupo}
                teclas={teclas}
              />
            )}
            <ul className="grade-capas" data-lista data-group="por-jogo" aria-label="Progresso por jogo">
              {grupos[atual].map(({ jogo, p }, i) => (
                <li key={jogo.id}>
                  <button
                    className="card jogo-trofeu"
                    data-f
                    data-game={jogo.id}
                    data-autofocus={i === 0 || undefined}
                    data-completo={p.feitas === p.total || undefined}
                    title={jogo.name}
                    aria-label={`${jogo.name}. ${p.feitas} de ${p.total} conquistas`}
                    onClick={() => onAbrir(jogo)}
                  >
                    <span className="card-art">
                      <Arte jogo={jogo} tipo="cover" />
                    </span>
                    <span className="card-name">{jogo.name}</span>
                    <span className="progresso" data-completo={p.feitas === p.total || undefined}>
                      <span style={{ width: `${p.pct}%` }} />
                    </span>
                    <span className="card-sub">
                      <span>
                        {p.feitas} de {p.total}
                      </span>
                      <span>{p.feitas === p.total ? <Icone nome="trophy" /> : `${p.pct}%`}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {daEpic && <p className="dica">O app ainda não consegue ler o progresso dos jogos da Epic Games. Por isso, eles não aparecem aqui.</p>}
        </div>
      )}
    </div>
  );
}
