import type { Game, ResumoConquistas } from "../api";
import { progressoDe } from "../conquistas";
import { infoSync, precisaDeAtencao, type EstadoCard } from "../estadoSync";
import { duracao } from "../format";
import { Icone } from "../Icone";
import * as focus from "../nav/focus.js";
import { daPlataforma, NOME_PLATAFORMA, Origem, origemDe, Plataformas, type PlataformaLib } from "../Plataforma";
import { Arte } from "./Inicio";

export type FiltroLib = "todos" | "atencao" | "sincronizados" | "nunca-jogados";
export type OrdemLib = "nome" | "recentes" | "adicionados" | "tempo";

type Props = {
  jogos: Game[];
  estados: Record<number, EstadoCard>;
  resumos: Record<number, ResumoConquistas>;
  busca: string;
  filtro: FiltroLib;
  plataforma: PlataformaLib;
  teclas: Record<string, string>;
  onPlataforma: (v: PlataformaLib) => void;
  ordem: OrdemLib;
  onBusca: (v: string) => void;
  onFiltro: (v: FiltroLib) => void;
  onOrdem: (v: OrdemLib) => void;
  onAbrir: (j: Game) => void;
  onDestacar: (j: Game) => void;
  onAdicionar: () => void;
};

/** Tira acentos e caixa, para a busca achar "celeste" e "Céleste" do mesmo jeito. */
const limpa = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const FILTROS: [FiltroLib, string][] = [
  ["todos", "Todos os jogos"],
  ["atencao", "Precisam de atenção"],
  ["sincronizados", "Sincronizados"],
  ["nunca-jogados", "Nunca jogados"],
];

const nomeRecente = (j: Game) => j.last_played_at ?? Number.NEGATIVE_INFINITY;

function listaFiltrada(jogos: Game[], busca: string, filtro: FiltroLib, plataforma: PlataformaLib, ordem: OrdemLib): Game[] {
  let lista = daPlataforma(jogos, plataforma);
  if (busca.trim() !== "") lista = lista.filter((j) => limpa(j.name).includes(limpa(busca.trim())));
  if (filtro === "sincronizados") lista = lista.filter((j) => infoSync(j).tom === "ok");
  else if (filtro === "atencao") lista = lista.filter(precisaDeAtencao);
  else if (filtro === "nunca-jogados") lista = lista.filter((j) => j.last_played_at === null);
  switch (ordem) {
    case "recentes":
      lista = [...lista].sort((a, b) => nomeRecente(b) - nomeRecente(a) || a.name.localeCompare(b.name, "pt-BR"));
      break;
    case "adicionados":
      lista = [...lista].sort((a, b) => b.id - a.id);
      break;
    case "tempo":
      lista = [...lista].sort((a, b) => b.playtime_secs - a.playtime_secs || a.name.localeCompare(b.name, "pt-BR"));
      break;
    default:
      lista = [...lista].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
  return lista;
}

export function Biblioteca({ jogos, estados, resumos, busca, filtro, plataforma, teclas, onPlataforma, ordem, onBusca, onFiltro, onOrdem, onAbrir, onDestacar, onAdicionar }: Props) {
  const filtrando = busca.trim() !== "" || filtro !== "todos" || plataforma !== "todas";
  const visiveis = listaFiltrada(jogos, busca, filtro, plataforma, ordem);
  return (
    <div className="lib">
      <div className="lib-head">
        <h1>Biblioteca</h1>
        <span className="lib-count">
          {jogos.length === 0
            ? "Nenhum jogo"
            : filtrando
              ? `${visiveis.length} de ${jogos.length} ${jogos.length === 1 ? "jogo" : "jogos"}`
              : `${jogos.length} ${jogos.length === 1 ? "jogo" : "jogos"}`}
        </span>
        {jogos.length > 0 && (
          <button className="btn btn-glass lib-head-acao" data-f onClick={onAdicionar}>
            <Icone nome="plus" />
            <span>Adicionar jogo</span>
          </button>
        )}
      </div>
      {jogos.length === 0 ? (
        <section className="empty" aria-labelledby="vazio-titulo">
          <Icone nome="library" className="ico empty-ico" />
          <h2 id="vazio-titulo">Sua biblioteca está vazia</h2>
          <p>Adicione um jogo para o app guardar o save dele na pasta de sincronização.</p>
          <div className="empty-actions">
            <button className="btn btn-play" data-f data-autofocus onClick={onAdicionar}>
              <Icone nome="plus" />
              <span>Adicionar jogo</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="lib-bar" data-group="lib-tools" aria-label="Plataforma, busca, filtros e ordenação">
            <Plataformas jogos={jogos} valor={plataforma} onMudar={onPlataforma} teclas={teclas} />
            <label className="lib-busca">
              <Icone nome="search" />
              <input
                data-f
                type="text"
                autoComplete="off"
                placeholder="Buscar"
                aria-label="Buscar jogo pelo nome"
                value={busca}
                onChange={(e) => onBusca(e.target.value)}
              />
            </label>
            <select data-f data-libtab="estado" aria-label="Estado" title="Mostrar" data-ativo={filtro !== "todos" || undefined} value={filtro} onChange={(e) => onFiltro(e.target.value as FiltroLib)}>
              {FILTROS.map(([v, rotulo]) => (
                <option key={v} value={v}>
                  {rotulo}
                </option>
              ))}
            </select>
            <select data-f data-libtab="ordem" aria-label="Ordenar por" title="Ordenar por" value={ordem} onChange={(e) => onOrdem(e.target.value as OrdemLib)}>
              <option value="nome">Nome</option>
              <option value="recentes">Jogado recentemente</option>
              <option value="adicionados">Adicionado recentemente</option>
              <option value="tempo">Mais tempo de jogo</option>
            </select>
          </div>
          {visiveis.length === 0 ? (
            <section className="empty" aria-labelledby="sem-resultado-titulo">
              <Icone nome="library" className="ico empty-ico" />
              <h2 id="sem-resultado-titulo">Nenhum jogo com estes filtros</h2>
              <p>Nenhum jogo combina com a busca e os filtros escolhidos.</p>
              <div className="empty-actions">
                <button
                  className="btn fraco"
                  data-f
                  data-autofocus
                  onClick={() => {
                    onBusca("");
                    onFiltro("todos");
                    onPlataforma("todas");
                  }}
                >
                  <Icone nome="x" />
                  <span>Limpar filtros</span>
                </button>
              </div>
            </section>
          ) : (
            <ul className="lib-grid" data-group="lib-grid" aria-label="Seus jogos">
              {visiveis.map((j, i) => {
                const s = infoSync(j, estados[j.id]);
                const p = progressoDe(j, resumos[j.id]);
                return (
                  <li key={j.id}>
                    <button
                      className="card"
                      data-f
                      data-game={j.id}
                      data-autofocus={i === 0 || undefined}
                      title={j.name}
                      aria-label={`${j.name}. ${NOME_PLATAFORMA[origemDe(j)]}. ${s.rotulo}${p ? `. ${p.feitas} de ${p.total} conquistas` : ""}`}
                      onFocus={() => !focus.peloMouse() && onDestacar(j)}
                      onClick={() => onAbrir(j)}
                    >
                      <span className="card-art">
                        <Arte jogo={j} tipo="cover" />
                        {s.tom !== "ok" && (
                          <span className={`card-estado tone-${s.tom}`}>
                            <Icone nome={s.icone} />
                            <span>{s.rotulo}</span>
                          </span>
                        )}
                      </span>
                      <span className="card-name">{j.name}</span>
                      <span className="card-sub">
                        <Origem jogo={j} />
                        {p ? (
                          <span className="card-trofeus" data-completo={p.feitas === p.total || undefined}>
                            <Icone nome="trophy" />
                            {p.feitas}/{p.total}
                          </span>
                        ) : (
                          j.playtime_secs >= 60 && <span className="card-tempo">{duracao(j.playtime_secs)}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
