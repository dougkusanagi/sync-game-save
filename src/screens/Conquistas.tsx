import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Atalho } from "../Atalho";
import { api, textoDoErro, type Conquista, type Conquistas as Dados, type Game } from "../api";
import { dataDoDesbloqueio, filtrarOrdenar, nivelRotulo, NIVEIS, type Filtro, type Ordem, type Raridade } from "../conquistas";
import { haQuanto } from "../format";
import { Icone } from "../Icone";
import * as focus from "../nav/focus.js";
import { Abas, origemDe } from "../Plataforma";

export function IconeConquista({ a }: { a: Conquista }) {
  const [falhou, setFalhou] = useState(false);
  const src = a.unlocked ? a.icon : a.icon_gray || a.icon;
  return (
    <span className="conquista-icone" data-nivel={a.tier ?? "sem"} data-bloqueada={!a.unlocked || undefined} aria-hidden="true">
      {src && !falhou ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} /> : <Icone nome={a.unlocked ? "trophy" : "lock"} />}
    </span>
  );
}

/** Todo item recebe o foco: é assim que o controle e as setas percorrem a lista. */
function Item({ a, revelada, primeira, onRevelar }: { a: Conquista; revelada: boolean; primeira: boolean; onRevelar: () => void }) {
  const nasceuOculta = a.hidden && !a.unlocked;
  const oculta = nasceuOculta && !revelada;
  const id = useId();
  const data = dataDoDesbloqueio(a.unlock_time);
  const conteudo = (
    <>
      <IconeConquista a={a} />
      <span className="conquista-texto">
        <strong id={id}>{oculta ? "Conquista oculta" : a.name}</strong>
        <span id={`${id}-texto`}>{oculta ? "Selecione para revelar o que fazer." : a.description || "Sem descrição."}</span>
        <small id={`${id}-dados`}>
          {a.unlocked ? (
            <span title={data ?? undefined}>
              <span className={a.unlock_time ? "sr-only" : undefined}>Desbloqueada </span>
              {a.unlock_time ? haQuanto(a.unlock_time) : null}
            </span>
          ) : (
            <span className="sr-only">Bloqueada</span>
          )}
          {a.tier && (
            <span className="conquista-nivel" data-nivel={a.tier}>
              {nivelRotulo(a.tier)}
            </span>
          )}
          {a.percent !== null && <span title="Jogadores que desbloquearam">
              {a.percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%<span className="sr-only"> dos jogadores</span>
            </span>}
        </small>
      </span>
      {oculta && <Icone nome="olho" />}
    </>
  );
  const comum = { className: "conquista", "data-f": true, "data-bloqueada": !a.unlocked || undefined, "data-autofocus": primeira || undefined };
  // Depois de revelada, continua sendo o mesmo botão: trocar o elemento tiraria o foco dela.
  return (
    <li>
      {nasceuOculta ? (
        <button {...comum} onClick={oculta ? onRevelar : undefined}>
          {conteudo}
        </button>
      ) : (
        <div {...comum} tabIndex={-1} role="group" aria-labelledby={id} aria-describedby={`${id}-texto ${id}-dados`}>
          {conteudo}
        </div>
      )}
    </li>
  );
}

/** Todas as conquistas de um jogo, numa tela própria. */
export function Conquistas({ jogo, inicial, teclas, onVoltar }: { jogo: Game; inicial: string | null; teclas: Record<string, string>; onVoltar: () => void }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [raridade, setRaridade] = useState<Raridade>("todas");
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const [reveladas, setReveladas] = useState<Set<string>>(new Set());

  async function carregar(forcar: boolean) {
    setOcupado(true);
    setErro(null);
    try {
      setDados(await api.conquistas(jogo.id, forcar));
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  useEffect(() => {
    void carregar(false);
  }, [jogo.id]);

  // O foco espera os dados: antes deles, só existe o Voltar.
  const carregou = dados !== null;
  useEffect(() => {
    if (raiz.current) focus.focusFirst(raiz.current);
  }, [carregou]);

  const todas = dados?.set.achievements ?? [];
  const lista = useMemo(() => (dados ? filtrarOrdenar(dados.set.achievements, filtro, raridade, ordem) : []), [dados, filtro, raridade, ordem]);
  const comFoco = lista.some((a) => a.id === inicial) ? inicial : lista[0]?.id;
  // Os dados vêm da conta da Steam: num jogo da Epic, "0 desbloqueadas" seria falso.
  const daEpic = origemDe(jogo) === "epic";
  const filtrando = filtro !== "todas" || raridade !== "todas";
  const pct = dados ? Math.round(dados.summary.percent) : 0;
  const { unlocked = 0, total = 0, complete = false } = dados?.summary ?? {};

  return (
    <div className="lib conquistas-jogo" ref={raiz}>
      <button className="voltar" data-f data-som="voltar" onClick={onVoltar}>
        <Icone nome="voltar" />
        <span>Voltar</span>
      </button>
      <div className="lib-head" data-linha>
        <h1>
          <span className="sr-only">Conquistas de </span>
          {jogo.name}
        </h1>
        {dados && <span className="lib-count">{daEpic ? `${total} conquistas` : complete ? `Todas as ${total} conquistas desbloqueadas` : `${unlocked} de ${total} conquistas · ${pct}%`}</span>}
        {dados && (
          <button className="btn btn-glass lib-head-acao" data-f aria-disabled={ocupado || undefined} onClick={() => ocupado || void carregar(true)}>
            <Icone nome="refresh" />
            <span>{ocupado ? "Atualizando…" : "Atualizar"}</span>
          </button>
        )}
      </div>
      {!dados && !erro && (
        <p className="dica" role="status">
          Buscando as conquistas na Steam…
        </p>
      )}
      {erro && dados && (
        <p className="dica" role="alert">
          {erro}
        </p>
      )}
      {erro && !dados && (
        <div className="empty">
          <Icone nome="trophy" className="ico empty-ico" />
          <p role="alert">{erro}</p>
          <div className="empty-actions">
            <button className="btn btn-glass" data-f data-autofocus disabled={ocupado} onClick={() => void carregar(true)}>
              Tentar de novo
            </button>
          </div>
        </div>
      )}
      {dados && (
        <>
          {!daEpic && (
            <span className="progresso" data-completo={complete || undefined} aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </span>
          )}
          {daEpic && <p className="dica">O app ainda não consegue ler o seu progresso na Epic Games. Esta é a lista de conquistas da versão da Steam.</p>}
          {!daEpic && !dados.set.progress_known && <p className="dica">A Steam não mostrou o que você desbloqueou. Confira a privacidade do seu perfil.</p>}
          {dados.notice && <p className="dica">{dados.notice}</p>}
          {dados.from_cache && dados.fetched_at > 0 && <p className="dica">Mostrando o que ficou guardado {haQuanto(dados.fetched_at)}.</p>}
          {total > 0 && (
            <div className="lib-bar" data-linha aria-label="Filtro e ordenação">
              {!daEpic && (
                <Abas<Filtro>
                  rotulo="Mostrar"
                  abas={[
                    { id: "todas", nome: "Todas", total },
                    { id: "desbloqueadas", nome: "Desbloqueadas", total: unlocked },
                    { id: "bloqueadas", nome: "Bloqueadas", total: total - unlocked },
                  ]}
                  valor={filtro}
                  onMudar={setFiltro}
                  teclas={teclas}
                />
              )}
              <select data-f data-libtab="raridade" aria-label="Raridade" data-ativo={raridade !== "todas" || undefined} value={raridade} onChange={(e) => setRaridade(e.target.value as Raridade)}>
                <option value="todas">Todas as raridades</option>
                {NIVEIS.map((n) => {
                  const doNivel = todas.filter((a) => a.tier === n);
                  return (
                    <option key={n} value={n}>
                      {nivelRotulo(n)} ({daEpic ? doNivel.length : `${doNivel.filter((a) => a.unlocked).length} de ${doNivel.length}`})
                    </option>
                  );
                })}
              </select>
              <label className="lib-ordem">
                <Atalho tecla={teclas.filter} mudo />
                <span>Ordenar por</span>
                <select data-f data-libtab="ordem" aria-label="Ordenar por" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
                  <option value="recentes">Mais recentes</option>
                  <option value="raridade">Mais raras</option>
                  <option value="nome">Nome (A a Z)</option>
                </select>
              </label>
            </div>
          )}
          {lista.length === 0 ? (
            <div className="empty">
              <Icone nome="trophy" className="ico empty-ico" />
              <p>{filtrando ? "Nenhuma conquista com este filtro." : "Este jogo não tem conquistas na Steam."}</p>
              {filtrando && (
                <div className="empty-actions">
                  <button
                    className="btn btn-glass"
                    data-f
                    data-autofocus
                    onClick={() => {
                      setFiltro("todas");
                      setRaridade("todas");
                    }}
                  >
                    Limpar filtros
                  </button>
                </div>
              )}
            </div>
          ) : (
            <ul className="conquistas-lista" data-lista data-group="conquistas" aria-label="Conquistas">
              {lista.map((a) => (
                <Item key={a.id} a={a} primeira={a.id === comFoco} revelada={reveladas.has(a.id)} onRevelar={() => setReveladas((r) => new Set(r).add(a.id))} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
