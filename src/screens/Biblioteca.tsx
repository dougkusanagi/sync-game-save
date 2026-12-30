import { memo, useCallback, useMemo, useRef } from "react";
import type { Game, ResumoConquistas } from "../api";
import { progressoDe } from "../conquistas";
import { infoSync, precisaDeAtencao, type EstadoCard } from "../estadoSync";
import { duracao } from "../format";
import { dadoDaOrdem, ordenarJogos, tempoDeJogo, ultimaPartida, type Instalacao, type OrdemLib } from "../ordem";
import { Icone } from "../Icone";
import * as focus from "../nav/focus.js";
import { daPlataforma, NOME_PLATAFORMA, origemDe, Plataformas, type PlataformaLib } from "../Plataforma";
import { Arte } from "./Inicio";
import { SeletorOrdem } from "./SeletorOrdem";

export type FiltroLib = "todos" | "atencao" | "sincronizados" | "nunca-jogados";

type Props = {
  jogos: Game[];
  estados: Record<number, EstadoCard>;
  resumos: Record<number, ResumoConquistas>;
  instalacoes: Record<number, Instalacao>;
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

function listaFiltrada(jogos: Game[], busca: string, filtro: FiltroLib, plataforma: PlataformaLib): Game[] {
  let lista = daPlataforma(jogos, plataforma);
  if (busca.trim() !== "") lista = lista.filter((j) => limpa(j.name).includes(limpa(busca.trim())));
  if (filtro === "sincronizados") lista = lista.filter((j) => infoSync(j).tom === "ok");
  else if (filtro === "atencao") lista = lista.filter(precisaDeAtencao);
  else if (filtro === "nunca-jogados") lista = lista.filter((j) => ultimaPartida(j) === null && tempoDeJogo(j) === 0);
  return lista;
}

type PropsCartao = {
  jogo: Game;
  st: EstadoCard;
  dado: string | null;
  feitas?: number;
  total?: number;
  primeiro: boolean;
  onAbrir: (j: Game) => void;
  onDestacar: (j: Game) => void;
};

const Cartao = memo(function Cartao({ jogo: j, st, dado, feitas, total, primeiro, onAbrir, onDestacar }: PropsCartao) {
  const s = infoSync(j, st);
  const origem = origemDe(j);
  return (
    <li>
      <button
        className="card"
        data-f
        data-game={j.id}
        data-autofocus={primeiro || undefined}
        title={j.name}
        aria-label={`${j.name}. ${NOME_PLATAFORMA[origem]}. ${s.rotulo}${dado ? `. ${dado}` : ""}${total ? `. ${feitas} de ${total} conquistas` : ""}`}
        onFocus={() => !focus.peloMouse() && onDestacar(j)}
        onClick={() => onAbrir(j)}
      >
        <span className="card-art">
          <Arte jogo={j} tipo="cover" />
          {origem !== "pasta" && (
            <span className="card-loja" data-origem={origem}>
              <Icone nome={origem} />
            </span>
          )}
          {s.tom !== "ok" && (
            <span className={`card-estado tone-${s.tom}`}>
              <Icone nome={s.icone} />
              <span>{s.rotulo}</span>
            </span>
          )}
        </span>
        <span className="card-name">{j.name}</span>
        <span className="card-sub">
          {dado ? (
            <span className="card-tempo">{dado}</span>
          ) : total ? (
            <span className="card-trofeus" data-completo={feitas === total || undefined}>
              <Icone nome="trophy" />
              {feitas}/{total}
            </span>
          ) : (
            tempoDeJogo(j) >= 60 && <span className="card-tempo">{duracao(tempoDeJogo(j))}</span>
          )}
        </span>
      </button>
    </li>
  );
});

export function Biblioteca({ jogos, estados, resumos, instalacoes, busca, filtro, plataforma, teclas, onPlataforma, ordem, onBusca, onFiltro, onOrdem, onAbrir, onDestacar, onAdicionar }: Props) {
  const filtrando = busca.trim() !== "" || filtro !== "todos" || plataforma !== "todas";
  const visiveis = useMemo(() => ordenarJogos(listaFiltrada(jogos, busca, filtro, plataforma), ordem, { instalacoes, resumos }), [jogos, busca, filtro, plataforma, ordem, instalacoes, resumos]);
  // Funções fixas: mudar o destaque redesenha a tela, mas não cada cartão.
  const acoes = useRef({ onAbrir, onDestacar });
  acoes.current = { onAbrir, onDestacar };
  const abrir = useCallback((j: Game) => acoes.current.onAbrir(j), []);
  const destacar = useCallback((j: Game) => acoes.current.onDestacar(j), []);
  return (
    <div className="lib">
      <div className="lib-head" data-linha>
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
          <div className="lib-bar" data-linha data-group="lib-tools" aria-label="Plataforma, filtro e ordenação">
            <Plataformas jogos={jogos} valor={plataforma} onMudar={onPlataforma} teclas={teclas} />
            <select data-f data-libtab="estado" aria-label="Estado" title="Mostrar" data-ativo={filtro !== "todos" || undefined} value={filtro} onChange={(e) => onFiltro(e.target.value as FiltroLib)}>
              {FILTROS.map(([v, rotulo]) => (
                <option key={v} value={v}>
                  {rotulo}
                </option>
              ))}
            </select>
            <SeletorOrdem tecla={teclas.filter} ordem={ordem} onOrdem={onOrdem} />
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
            <ul className="lib-grid grade-capas" data-lista data-group="lib-grid" aria-label="Seus jogos">
              {visiveis.map((j, i) => {
                const p = progressoDe(j, resumos[j.id]);
                return (
                  <Cartao
                    key={j.id}
                    jogo={j}
                    st={estados[j.id]}
                    dado={dadoDaOrdem(j, ordem, { instalacoes })}
                    feitas={p?.feitas}
                    total={p?.total}
                    primeiro={i === 0}
                    onAbrir={abrir}
                    onDestacar={destacar}
                  />
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
