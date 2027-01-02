import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "../Dialog";
import {
  api,
  emWails,
  escolherArquivoExe,
  escolherArquivoSave,
  escolherPasta,
  instalarAtualizacao,
  textoDoErro,
  verificarAtualizacao,
  type Atualizacao,
  type Estado,
  type Game,
  type ResumoLadoConflito,
  type Temas,
  type VersaoSave,
} from "../api";
import { contagemDeArquivos, dataHoraLegivel, duracao, tamanhoLegivel, versaoLegivel, haQuanto } from "../format";
import { infoSync, type EstadoCard } from "../estadoSync";
import { NOME_LOJA, nuvemDaLoja } from "../lojas";
import { som, type ConfigSom } from "../som";
import { EscolhaDaNuvem } from "./ImportarLojas";
import { caminhoLegivel } from "../caminhos";
import { Icone } from "../Icone";
import { Assinatura } from "../Marca";
import { acharTema } from "../temas";
import * as focus from "../nav/focus.js";

export function PararJogo({ jogo, onClose }: { jogo: Game; onClose: () => void }) {
  const [estado, setEstado] = useState<"esperando" | "forcar" | "fechado" | "ausente" | "erro" | "forcando">("esperando");
  const [erro, setErro] = useState("");
  useEffect(() => {
    let ativo = true;
    api.pararJogo(jogo.id).then((resta) => {
      if (ativo) setEstado(resta === null ? "ausente" : resta ? "forcar" : "fechado");
    }).catch((e) => { if (ativo) { setErro(textoDoErro(e)); setEstado("erro"); } });
    return () => { ativo = false; };
  }, [jogo.id]);
  async function forcar() {
    setEstado("forcando");
    try { await api.forcarParadaJogo(jogo.id); setEstado("fechado"); }
    catch (e) { setErro(textoDoErro(e)); setEstado("erro"); }
  }
  return (
    <Dialog titulo={`Parar ${jogo.name}`} onClose={onClose} focoKey={estado}>
      {estado === "esperando" && <p role="status">Pedindo para o jogo fechar. Aguarde enquanto ele salva e encerra.</p>}
      {estado === "forcar" && <><p>O jogo ainda está aberto. Forçar o fechamento pode corromper ou perder o save. Se possível, salve e feche o jogo normalmente.</p><div className="acoes coluna-movel parada-acoes"><button className="btn fraco" data-f data-autofocus onClick={onClose}>Continuar aguardando</button><button className="btn perigo" data-f onClick={() => void forcar()}>Forçar fechamento</button></div></>}
      {estado === "forcando" && <p role="status">Fechando o jogo. A sincronização começa depois que todos os processos terminarem.</p>}
      {estado === "fechado" && <><p role="status">O pedido foi concluído. A sincronização começa depois que o jogo terminar de fechar.</p><button className="btn" data-f onClick={onClose}>Entendi</button></>}
      {estado === "ausente" && <><p role="status">O jogo não está sendo acompanhado. Se ele ainda estiver aberto, feche-o pelo próprio jogo.</p><button className="btn" data-f onClick={onClose}>Entendi</button></>}
      {estado === "erro" && <><p role="alert">{erro}</p><button className="btn" data-f onClick={onClose}>Fechar</button></>}
    </Dialog>
  );
}

/** Enquanto a loja não abre o jogo: ver o que ela está pedindo ou parar de esperar. */
export function EsperaLoja({ jogo, st, onClose }: { jogo: Game; st?: EstadoCard; onClose: () => void }) {
  const [erro, setErro] = useState("");
  const [cancelando, setCancelando] = useState(false);
  const loja = NOME_LOJA[jogo.loja?.nome ?? "steam"];
  const s = infoSync(jogo, st);
  const texto =
    st === "loja_espera"
      ? `A ${loja} fez uma pergunta e só abre o jogo depois da sua resposta. Pode ser um aviso sobre o save na nuvem, uma atualização ou um termo de uso.`
      : st === "loja_demora"
        ? `O jogo ainda não abriu. A ${loja} pode estar atualizando o jogo, pedindo login ou mostrando um aviso.`
        : `O app pediu o jogo à ${loja} e está esperando ele aparecer.`;
  return (
    <Dialog titulo={s.rotulo} onClose={onClose}>
      <p role="status">{texto}</p>
      <p className="dica">Se você parar de esperar, a {loja} ainda pode abrir o jogo. Nesse caso, feche-o e abra de novo por aqui, para o app cuidar do save.</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes coluna-movel">
        <button
          className="btn fraco"
          data-f
          disabled={cancelando}
          onClick={() => {
            setCancelando(true);
            // O diálogo fecha quando a espera acabar.
            api.cancelarEspera(jogo.id).then((havia) => havia || onClose(), (e) => { setCancelando(false); setErro(textoDoErro(e)); });
          }}
        >
          Parar de esperar
        </button>
        <button className="btn primario" data-f data-autofocus onClick={() => void api.mostrarLoja(jogo.id).then(() => setErro(""), (e) => setErro(textoDoErro(e)))}>
          Ver a {loja}
        </button>
      </div>
    </Dialog>
  );
}

const LOTE_VERSOES = 20;

/** Versões guardadas de um jogo, com restauração. O save atual vai antes para a pasta de backups. */
/** Com `restaurar`, abre já pedindo a confirmação dessa versão. */
export function Versoes({ jogo, restaurar: inicial, onClose }: { jogo: Game; restaurar?: string; onClose: () => void }) {
  const [lista, setLista] = useState<VersaoSave[] | null>(null);
  const [soGuardadas, setSoGuardadas] = useState(false);
  const [visiveis, setVisiveis] = useState(LOTE_VERSOES);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  // Versão com o nome em edição.
  const [edicao, setEdicao] = useState<{ id: string; nome: string } | null>(null);
  const [resultado, setResultado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api
      .versoes(jogo.id)
      .then((l) => {
        setLista(l);
        const i = l.findIndex((v) => v.id === inicial);
        if (i < 0) return;
        setVisiveis((n) => Math.max(n, i + 1));
        setConfirmar(l[i].id);
      })
      .catch((e) => setErro(textoDoErro(e)));
  }, [jogo.id]);

  async function restaurar(v: string) {
    setOcupado(true);
    setErro(null);
    try {
      setResultado(await api.restaurarVersao(jogo.id, v));
      setConfirmar(null);
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function guardar(id: string, nome: string, ligar: boolean) {
    setOcupado(true);
    setErro(null);
    try {
      await api.guardarVersao(jogo.id, id, nome, ligar);
      const nova = await api.versoes(jogo.id);
      setLista(nova);
      setEdicao(null);
      if (!nova.some((v) => v.guardada)) setSoGuardadas(false);
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  // Os botões da linha trocam ao confirmar ou dar nome: o foco acompanha e depois volta à versão.
  const ul = useRef<HTMLUListElement>(null);
  const origem = useRef<string | null>(null);
  useEffect(() => {
    const id = edicao?.id ?? confirmar;
    if (id) origem.current = id;
    if (!origem.current) return;
    const linha = ul.current?.querySelector(`[data-versao="${CSS.escape(origem.current)}"]`);
    if (!id) origem.current = null;
    const alvo = linha ?? ul.current;
    if (alvo) focus.focusFirst(alvo);
  }, [edicao?.id, confirmar]);

  const guardadas = lista?.filter((v) => v.guardada) ?? [];
  const mostradas = soGuardadas ? guardadas : (lista ?? []);

  return (
    <Dialog titulo={`Versões de ${jogo.name}`} onClose={onClose} focoKey={lista?.length ?? -1}>
      {lista === null && !erro && <p>Carregando versões…</p>}
      {lista?.length === 0 && <p>Ainda não há versões guardadas. A primeira aparece depois que você jogar com a sincronização ligada.</p>}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {resultado && (
        <p className="caixa ok" role="status">
          Versão restaurada. O save que estava aqui antes foi guardado em <code className="caminho">{resultado}</code>.
        </p>
      )}
      {jogo.loja && nuvemDaLoja(jogo) && !!lista?.length && (
        <p className="caixa aviso">A {NOME_LOJA[jogo.loja.nome]} também guarda este save. Depois de restaurar, abra o jogo; se ela perguntar qual save usar, escolha o deste computador.</p>
      )}
      {!!lista?.length && (
        <div className="linha versoes-resumo">
          <span className="dica">
            {lista.length} {lista.length === 1 ? "versão ocupa" : "versões ocupam"} {tamanhoLegivel(lista.reduce((t, v) => t + v.bytes, 0))} na pasta de sincronização
          </span>
          {guardadas.length > 0 && (
            <button className="btn fraco btn-pequeno" data-f aria-pressed={soGuardadas} onClick={() => setSoGuardadas(!soGuardadas)}>
              <Icone nome="star" />
              <span>Só guardadas ({guardadas.length})</span>
            </button>
          )}
        </div>
      )}
      <ul className="lista" ref={ul}>
        {mostradas.slice(0, visiveis).map((versao) => {
          const v = versao.id;
          const atual = lista?.[0]?.id === v;
          const { quando, pc } = versaoLegivel(v);
          return (
            <li key={v} className="item-versao" data-versao={v} data-atual={atual || undefined}>
              <span>
                <strong>
                  {versao.guardada && <Icone nome="star" />} {versao.nome || quando}
                </strong>
                <small>
                  {versao.nome && `${quando} · `}
                  {haQuanto(Number(v.split("_")[0]) || null)} · {pc}
                  {atual && " · mais recente"}
                </small>
                <small>
                  {versao.arquivos > 0 && contagemDeArquivos(versao.arquivos, versao.bytes)}
                  {!!versao.tempo_secs && ` · ${duracao(versao.tempo_secs)} de jogo`}
                  {versao.igual_local && " · igual ao save deste PC"}
                </small>
              </span>
              {edicao?.id === v ? (
                <form
                  className="linha versao-nome"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void guardar(v, edicao.nome, true);
                  }}
                >
                  <input data-f aria-label="Nome da versão (opcional)" placeholder="Nome (opcional)" maxLength={60} value={edicao.nome} onChange={(e) => setEdicao({ id: v, nome: e.target.value })} />
                  <button className="btn primario" data-f disabled={ocupado}>
                    {ocupado ? "Salvando…" : "Salvar"}
                  </button>
                  {versao.guardada && (
                    <button type="button" className="btn fraco" data-f disabled={ocupado} onClick={() => void guardar(v, "", false)}>
                      Deixar de guardar
                    </button>
                  )}
                  <button type="button" className="btn fraco" data-f onClick={() => setEdicao(null)}>
                    Cancelar
                  </button>
                </form>
              ) : confirmar === v ? (
                <span className="linha">
                  <button className="btn perigo" data-f disabled={ocupado} onClick={() => restaurar(v)}>
                    {ocupado ? "Restaurando…" : "Confirmar"}
                  </button>
                  <button className="btn fraco" data-f onClick={() => setConfirmar(null)}>
                    Cancelar
                  </button>
                </span>
              ) : (
                <span className="linha">
                  <button
                    className="btn fraco"
                    data-f
                    onClick={() => {
                      setConfirmar(null);
                      setEdicao({ id: v, nome: versao.nome });
                    }}
                  >
                    {versao.guardada ? "Editar" : "Guardar"}
                  </button>
                  <button
                    className="btn fraco"
                    data-f
                    onClick={() => {
                      setEdicao(null);
                      setConfirmar(v);
                    }}
                  >
                    Restaurar
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {mostradas.length > visiveis && (
        <button className="btn fraco" data-f onClick={() => setVisiveis(visiveis + LOTE_VERSOES)}>
          Mostrar mais {Math.min(LOTE_VERSOES, mostradas.length - visiveis)}
        </button>
      )}
      {edicao && <p className="dica">Uma versão guardada nunca é apagada pelo limite de versões.</p>}
      {confirmar && <p className="dica">O save atual será guardado em backup antes de restaurar. Feche o jogo antes.</p>}
      <div className="acoes">
        <button className="btn fraco" data-f onClick={() => api.abrirBackups(jogo.id).then(() => setErro(null), (e) => setErro(textoDoErro(e)))}>
          Abrir backups deste PC
        </button>
      </div>
    </Dialog>
  );
}

/** Conflito: os dois lados mudaram. Quem decide é o usuário; o lado descartado fica guardado. */
export function Conflito({
  jogo,
  local,
  nuvem,
  onEscolher,
  onClose,
}: {
  jogo: Game;
  local?: ResumoLadoConflito;
  nuvem?: ResumoLadoConflito;
  onEscolher: (c: "local" | "nuvem") => void;
  onClose: () => void;
}) {
  const sumiu = local?.files === 0;
  return (
    <Dialog titulo={sumiu ? "Save não encontrado neste PC" : "Dois saves diferentes"} onClose={onClose} largo={!!(local || nuvem)}>
      {sumiu ? (
        <p>
          O save de <strong>{jogo.name}</strong> não está mais neste PC, mas há uma versão guardada na pasta de sincronização. Restaure essa versão para continuar de onde parou. Se abrir sem o save, a versão guardada continua em “Versões”.
        </p>
      ) : (
        <p>
          O save de <strong>{jogo.name}</strong> mudou neste PC e também na pasta de sincronização. Escolha qual manter. O outro fica guardado: o da pasta continua em “Versões”, e o deste PC vai para os backups, que você também abre por lá.
        </p>
      )}
      {(local || nuvem) && (
        <div className="conflito-lados">
          {local && (
            <div className="caixa conflito-lado">
              <strong>Neste PC</strong>
              <small>{sumiu ? "Nenhum save encontrado" : `Alterado em ${dataHoraLegivel(local.updated_at)}`}</small>
              <small>
                {local.files} {local.files === 1 ? "arquivo" : "arquivos"} · {tamanhoLegivel(local.bytes)}
              </small>
            </div>
          )}
          {nuvem && (
            <div className="caixa conflito-lado">
              <strong>Na pasta de sincronização{nuvem.device ? ` (${nuvem.device})` : ""}</strong>
              <small>Salvo em {dataHoraLegivel(nuvem.updated_at)}</small>
              <small>
                {nuvem.files} {nuvem.files === 1 ? "arquivo" : "arquivos"} · {tamanhoLegivel(nuvem.bytes)}
              </small>
            </div>
          )}
        </div>
      )}
      <div className="acoes coluna-movel">
        {sumiu ? (
          <>
            <button className="btn primario" data-f onClick={() => onEscolher("nuvem")}>
              Restaurar e jogar
            </button>
            <button className="btn" data-f onClick={() => onEscolher("local")}>
              Abrir sem o save
            </button>
          </>
        ) : (
          <>
            <button className="btn primario" data-f onClick={() => onEscolher("local")}>
              Usar o save deste PC
            </button>
            <button className="btn" data-f onClick={() => onEscolher("nuvem")}>
              Usar o da pasta de sincronização
            </button>
          </>
        )}
        <button className="btn fraco" data-f data-autofocus onClick={onClose}>
          Cancelar
        </button>
      </div>
    </Dialog>
  );
}

export function Travado({ jogo, pc, onForcar, onClose }: { jogo: Game; pc: string; onForcar: () => void; onClose: () => void }) {
  return (
    <Dialog titulo="Jogo aberto em outro PC" onClose={onClose}>
      <p>
        <strong>{jogo.name}</strong> parece estar aberto em <strong>{pc}</strong>. Abrir aqui ao mesmo tempo pode criar dois saves diferentes.
      </p>
      <div className="acoes coluna-movel">
        <button className="btn primario" data-f data-autofocus onClick={onClose}>
          Cancelar
        </button>
        <button className="btn" data-f onClick={onForcar}>
          Abrir mesmo assim
        </button>
      </div>
    </Dialog>
  );
}

export function SemSync({ mensagem, onSem, onClose }: { mensagem: string; onSem: () => void; onClose: () => void }) {
  return (
    <Dialog titulo="Não foi possível sincronizar" onClose={onClose}>
      <p role="alert">{mensagem}</p>
      <div className="acoes coluna-movel">
        <button className="btn primario" data-f data-autofocus onClick={onClose}>
          Cancelar
        </button>
        <button className="btn" data-f onClick={onSem}>
          Jogar sem sincronizar
        </button>
      </div>
    </Dialog>
  );
}

export function Remover({ jogo, onConfirmar, onClose }: { jogo: Game; onConfirmar: () => void; onClose: () => void }) {
  return (
    <Dialog titulo="Remover da biblioteca" onClose={onClose}>
      <p>
        Remover <strong>{jogo.name}</strong> da biblioteca? Os saves deste PC e os da pasta de sincronização continuam onde estão. Nada é apagado.
      </p>
      <div className="acoes coluna-movel">
        <button className="btn primario" data-f data-autofocus onClick={onClose}>
          Cancelar
        </button>
        <button className="btn perigo" data-f onClick={onConfirmar}>
          Remover
        </button>
      </div>
    </Dialog>
  );
}

/** Ações menos frequentes de um jogo, abertas por "Mais opções" ou pelo botão Opções. */
/** Edita os dados da biblioteca sem mover nem alterar arquivos de save. */
export function EditarJogo({ jogo, onClose, onSaved }: { jogo: Game; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(jogo.name);
  const [exe, setExe] = useState(jogo.exe);
  const [paths, setPaths] = useState(jogo.save_paths);
  const [loja, setLoja] = useState(jogo.loja);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function adicionarPasta() {
    const p = await escolherPasta("Escolha uma pasta de save");
    if (!p) return;
    const logical = await api.converterCaminho(p, jogo.install_dir);
    setPaths((atual) => atual.includes(logical) ? atual : [...atual, logical]);
  }

  async function adicionarArquivo() {
    const p = await escolherArquivoSave("Escolha um arquivo de save");
    if (!p) return;
    const logical = await api.converterCaminho(p, jogo.install_dir);
    setPaths((atual) => atual.includes(logical) ? atual : [...atual, logical]);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro(null);
    try {
      await api.editarJogo(jogo.id, { name: nome.trim(), exe, install_dir: jogo.install_dir, catalog_id: jogo.catalog_id, save_paths: paths, loja });
      onSaved();
    } catch (err) {
      setErro(textoDoErro(err));
      setOcupado(false);
    }
  }

  return <Dialog titulo={`Editar ${jogo.name}`} onClose={onClose}>
    <form className="coluna" onSubmit={(e) => void salvar(e)}>
      <label className="campo">Nome do jogo<input data-f data-autofocus value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></label>
      {loja ? <><p className="dica">Este jogo abre pela {NOME_LOJA[loja.nome]}.</p><EscolhaDaNuvem nome="nuvem" loja={loja} onMudar={(nuvem) => setLoja({ ...loja, nuvem })} /></> : <div className="campo">Executável<div className="linha"><code className="caminho">{exe}</code><button type="button" className="btn fraco" data-f onClick={async () => { const p = await escolherArquivoExe("Escolha o executável do jogo"); if (p) setExe(p); }}>Trocar…</button></div></div>}
      <fieldset className="campo"><legend>Caminhos de save</legend>
        {paths.map((p) => <label className="opcao" key={p}><input type="checkbox" data-f checked onChange={() => setPaths((atual) => atual.filter((x) => x !== p))} /><code className="caminho">{caminhoLegivel(p)}</code></label>)}
        {paths.length === 0 && <p className="dica">{nuvemDaLoja({ loja }) ? "Sem caminhos de save; o app não guarda cópias." : "Sem caminhos de save; o jogo não será sincronizado."}</p>}
        <button type="button" className="btn fraco" data-f onClick={() => void adicionarPasta()}>Adicionar pasta de save…</button>
        <button type="button" className="btn fraco" data-f onClick={() => void adicionarArquivo()}>Adicionar arquivo de save…</button>
      </fieldset>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes"><button type="button" className="btn fraco" data-f onClick={onClose}>Cancelar</button><button className="btn primario" data-f disabled={ocupado || !nome.trim() || !exe}>{ocupado ? "Salvando…" : "Salvar alterações"}</button></div>
    </form>
  </Dialog>;
}

function Volume({ nome, valor, desligado, onMudar }: { nome: string; valor: number; desligado: boolean; onMudar: (v: number) => void }) {
  const pct = Math.round(valor * 100);
  return (
    <div className="linha volume" data-desligado={desligado || undefined} role="group" aria-label={`Volume ${nome}`}>
      <span>Volume</span>
      <button type="button" className="btn fraco" data-f disabled={desligado || pct <= 0} aria-label={`Diminuir volume ${nome}`} onClick={() => onMudar(Math.max(0, valor - 0.05))}>
        −
      </button>
      <span className="volume-barra" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      <output aria-live="polite">{pct}%</output>
      <button type="button" className="btn fraco" data-f disabled={desligado || pct >= 100} aria-label={`Aumentar volume ${nome}`} onClick={() => onMudar(Math.min(1, valor + 0.05))}>
        +
      </button>
    </div>
  );
}

function SteamConfig({
  estado,
  rodar,
  ocupado,
}: {
  estado: Estado;
  rodar: (fn: () => Promise<string | void>) => Promise<void>;
  ocupado: boolean;
}) {
  const [steamId, setSteamId] = useState("");
  const valido = /^\d{17}$/.test(steamId.trim());

  return (
    <fieldset className="campo">
      <legend>Conquistas da Steam</legend>
      <p className="dica">
        Não precisa configurar nada: o app usa a conta da Steam deste PC. Para o progresso aparecer, o seu perfil precisa mostrar os detalhes dos
        jogos como públicos (na Steam: Perfil › Editar perfil › Privacidade).
      </p>
      <p>{estado.steam_id ? `Conta da Steam encontrada (SteamID ${estado.steam_id}).` : "Nenhuma conta da Steam encontrada neste PC. Entre na Steam neste PC e abra o app de novo."}</p>
      <details>
        <summary data-f tabIndex={0}>
          Usar outra conta
        </summary>
        <label className="campo">
          SteamID64
          <input
            data-f
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={17}
            value={steamId}
            placeholder="Ex.: 76561198000000000"
            onChange={(e) => setSteamId(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        {steamId !== "" && !valido && <p className="erro">O SteamID64 tem 17 números.</p>}
        <div className="linha">
          <button
            className="btn fraco"
            data-f
            disabled={!valido || ocupado}
            onClick={() =>
              rodar(async () => {
                await api.definirCredenciaisSteam("", steamId.trim());
                setSteamId("");
                return "Conta da Steam trocada neste PC.";
              })
            }
          >
            Usar esta conta
          </button>
          <button
            className="btn fraco"
            data-f
            disabled={ocupado}
            onClick={() =>
              rodar(async () => {
                await api.definirCredenciaisSteam("", "");
                return "O app voltou a usar a conta da Steam deste PC.";
              })
            }
          >
            Usar a conta deste PC
          </button>
        </div>
      </details>
    </fieldset>
  );
}

function TemaConfig({ temas, onTrocar }: { temas: Temas | null; onTrocar: (id: string) => void }) {
  const atual = acharTema(temas);
  return (
    <div className="campo">
      <label className="campo">
        Aparência
        <select data-f value={temas?.atual ?? ""} disabled={!temas} onChange={(e) => onTrocar(e.target.value)}>
          {!temas && <option value="">Carregando…</option>}
          {temas?.temas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.builtin ? "" : " (instalado)"}
            </option>
          ))}
        </select>
      </label>
      {atual && !atual.builtin && (
        <small className="dica">
          {atual.author} · versão {atual.version}
        </small>
      )}
    </div>
  );
}

export function SomConfig() {
  const [c, setC] = useState<ConfigSom>(() => som.obter());
  const mudar = (p: Partial<ConfigSom>) => {
    som.definir(p);
    setC(som.obter());
  };
  return (
    <fieldset className="campo">
      <legend>Som</legend>
      <label className="opcao chave">
        <input type="checkbox" data-f checked={c.efeitos} onChange={(e) => mudar({ efeitos: e.target.checked })} />
        <span>Sons da interface</span>
      </label>
      <Volume nome="dos sons da interface" valor={c.volEfeitos} desligado={!c.efeitos} onMudar={(v) => mudar({ volEfeitos: v })} />
      <label className="opcao chave">
        <input type="checkbox" data-f checked={c.fundo} onChange={(e) => mudar({ fundo: e.target.checked })} />
        <span>Música ambiente</span>
      </label>
      <Volume nome="da música ambiente" valor={c.volFundo} desligado={!c.fundo} onMudar={(v) => mudar({ volFundo: v })} />
      <small className="dica">Sons que se repetem ficam mais baixos. O som para sozinho enquanto um jogo está aberto ou a janela está escondida.</small>
    </fieldset>
  );
}

function SteamGridDBConfig({
  estado,
  rodar,
  ocupado,
}: {
  estado: Estado;
  rodar: (fn: () => Promise<string | void>) => Promise<void>;
  ocupado: boolean;
}) {
  const [chave, setChave] = useState("");
  const temChave = chave.trim().length > 0;
  return (
    <fieldset className="campo">
      <legend>Capas dos jogos (SteamGridDB)</legend>
      <p className="dica">
        Para jogos que não estão na Steam, o app busca capas no SteamGridDB quando há uma chave configurada. A chave fica guardada só neste PC.
      </p>
      <p>{estado.steamgriddb_configurada ? "Chave do SteamGridDB configurada neste PC." : "Nenhuma chave do SteamGridDB configurada."}</p>
      <details>
        <summary data-f tabIndex={0}>
          {estado.steamgriddb_configurada ? "Trocar ou remover chave" : "Configurar chave"}
        </summary>
        <label className="campo">
          Chave de API do SteamGridDB
          <input
            data-f
            type="password"
            autoComplete="off"
            value={chave}
            placeholder="Cole sua chave de API"
            onChange={(e) => setChave(e.target.value)}
          />
        </label>
        <div className="linha">
          <button
            className="btn fraco"
            data-f
            disabled={!temChave || ocupado}
            onClick={() =>
              rodar(async () => {
                await api.definirChaveSteamGridDB(chave.trim());
                setChave("");
                return "Chave do SteamGridDB salva neste PC.";
              })
            }
          >
            Salvar chave
          </button>
          {estado.steamgriddb_configurada && (
            <button
              className="btn fraco"
              data-f
              disabled={ocupado}
              onClick={() =>
                rodar(async () => {
                  await api.definirChaveSteamGridDB("");
                  setChave("");
                  return "Chave do SteamGridDB removida.";
                })
              }
            >
              Remover chave
            </button>
          )}
        </div>
      </details>
    </fieldset>
  );
}

export function Configuracoes({ estado, temas, onTema, onClose, onMudou, onSobre }: { estado: Estado; temas: Temas | null; onTema: (id: string) => void; onClose: () => void; onMudou: () => Promise<void>; onSobre: () => void }) {
  const [nome, setNome] = useState(estado.nome_pc);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function rodar(fn: () => Promise<string | void>) {
    setOcupado(true);
    setErro(null);
    setMsg(null);
    try {
      const m = await fn();
      // A confirmação só aparece depois que os campos já mostram o novo estado.
      await onMudou();
      if (m) setMsg(m);
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog titulo="Configurações" onClose={onClose} largo>
      <div className="config-grade">
        <section className="config-grupo">
          <h3><Icone nome="cloudSync" /> Sincronização</h3>
        <div className="campo">
          Pasta de sincronização
          <div className="linha">
            <code className="caminho" title={estado.pasta_sync ?? ""}>
              {estado.pasta_sync ?? "Nenhuma"}
            </code>
            <button
              className="btn fraco"
              data-f
              data-autofocus
              disabled={ocupado}
              onClick={() =>
                rodar(async () => {
                  const p = await escolherPasta("Escolha a pasta de sincronização dos saves");
                  if (!p) return;
                  await api.definirPastaSync(p);
                  return "Pasta de sincronização atualizada. Os saves já guardados na pasta antiga não foram movidos.";
                })
              }
            >
              Mudar…
            </button>
          </div>
        </div>
        {estado.pasta_sync !== null && estado.perfil && estado.perfil.pcs.length > 0 && (
          <div className="campo">
            Tempo de jogo entre PCs
            {estado.perfil.problema ? (
              <p className="caixa aviso" role="status">{estado.perfil.problema}</p>
            ) : (
              <div className="linha">
                <span>
                  {estado.perfil.pcs.length > 1
                    ? `Somado de ${new Intl.ListFormat("pt-BR").format(estado.perfil.pcs)}.`
                    : "Só este PC, por enquanto. Escolha a mesma pasta em outro PC para somar o tempo dos dois."}
                </span>
              </div>
            )}
          </div>
        )}
        <label className="campo">
          Versões guardadas por jogo
          <select
            data-f
            value={estado.manter_versoes}
            onChange={(e) => {
              const n = Number(e.target.value);
              void rodar(async () => {
                await api.definirManterVersoes(n);
                return n === 0 ? "O app vai guardar todas as versões." : `O app vai guardar as ${n} versões mais recentes de cada jogo.`;
              });
            }}
          >
            <option value={0}>Todas</option>
            <option value={50}>As 50 mais recentes</option>
            <option value={20}>As 20 mais recentes</option>
            <option value={10}>As 10 mais recentes</option>
          </select>
          <small className="dica">
            Com um limite, as versões mais antigas de um jogo, inclusive as de outros PCs, são apagadas da pasta de sincronização depois do próximo envio dele. A versão atual e as que você guardou nunca são apagadas.
          </small>
        </label>
        <div className="campo">
          Catálogo de jogos
          <div className="linha">
            <span>{estado.catalogo_pronto ? "Baixado" : "Ainda não baixado"}</span>
            <button className="btn fraco" data-f disabled={ocupado} onClick={() => rodar(async () => `Catálogo atualizado: ${await api.atualizarCatalogo()} jogos.`)}>
              {ocupado ? "Atualizando…" : estado.catalogo_pronto ? "Atualizar" : "Baixar"}
            </button>
          </div>
        </div>
        </section>
        <section className="config-grupo">
          <h3><Icone nome="sun" /> Aparência e som</h3>
          <TemaConfig temas={temas} onTrocar={onTema} />
          <SomConfig />
        </section>
        <section className="config-grupo">
          <h3><Icone nome="trophy" /> Contas e capas</h3>
          <SteamConfig estado={estado} rodar={rodar} ocupado={ocupado} />
          <SteamGridDBConfig estado={estado} rodar={rodar} ocupado={ocupado} />
        </section>
        <section className="config-grupo">
          <h3><Icone nome="monitor" /> Aplicativo</h3>
        <label className="campo">
          Nome deste PC
          <div className="linha">
            <input data-f value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} />
            <button className="btn fraco" data-f disabled={ocupado || nome.trim() === "" || nome === estado.nome_pc} onClick={() => rodar(async () => { await api.definirNomePc(nome); return "Nome atualizado."; })}>
              Salvar
            </button>
          </div>
        </label>
        <label className="opcao chave">
          <input
            type="checkbox"
            data-f
            checked={estado.iniciar_com_sistema}
            onChange={(e) => {
              const ligar = e.target.checked;
              void rodar(async () => {
                await api.definirIniciarComSistema(ligar);
                return ligar ? "O app vai abrir com o sistema, só com o ícone na bandeja." : "O app não abre mais com o sistema.";
              });
            }}
          />
          <span>Abrir junto com o sistema, só na bandeja</span>
        </label>
        <label className="opcao chave">
          <input
            type="checkbox"
            data-f
            checked={estado.abrir_em_tela_cheia}
            onChange={(e) => {
              const ligar = e.target.checked;
              void rodar(async () => {
                await api.definirAbrirEmTelaCheia(ligar);
                return ligar ? "O app vai abrir em tela cheia." : "O app vai abrir em janela maximizada.";
              });
            }}
          />
          <span>Abrir em tela cheia (F11 ou Start no controle alterna)</span>
        </label>
        <div className="campo">
          Registros de sincronização
          <div className="linha">
            <span>Se um save não sincronizar, estes arquivos mostram o que aconteceu.</span>
            <button
              className="btn fraco"
              data-f
              onClick={() => api.abrirPastaDeLogs().then(() => setErro(null), (e) => setErro(textoDoErro(e)))}
            >
              Abrir pasta dos registros
            </button>
          </div>
        </div>
          <button className="btn fraco" data-f onClick={onSobre}>
            Sobre
          </button>
        </section>
      </div>
      {(msg || erro) && (
        <div className="config-aviso">
        {msg && (
          <p className="caixa ok" role="status">
            {msg}
          </p>
        )}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        </div>
      )}
    </Dialog>
  );
}

export function Sobre({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<{ nome: string; versao: string; build: string } | null>(null);
  const [atualizacao, setAtualizacao] = useState<Atualizacao | null>(null);
  const [verificando, setVerificando] = useState(true);
  const [instalando, setInstalando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api.sobre()
      .then(setInfo)
      .catch(() => setInfo({ nome: "Sync Game Save", versao: "desconhecida", build: "" }));
  }, []);

  async function verificar() {
    setVerificando(true);
    setErro(null);
    try {
      setAtualizacao(await verificarAtualizacao());
    } catch (e) {
      console.error(e);
      setErro(emWails ? textoDoErro(e) : "Não foi possível verificar atualizações agora. Confira sua conexão e tente de novo.");
    } finally {
      setVerificando(false);
    }
  }

  useEffect(() => {
    void verificar();
  }, []);

  async function instalar() {
    setInstalando(true);
    setErro(null);
    try {
      await instalarAtualizacao();
    } catch (e) {
      console.error(e);
      setErro("Não foi possível instalar a atualização. Confira sua conexão e tente de novo.");
      setInstalando(false);
    }
  }

  return (
    <Dialog titulo="Sobre" onClose={onClose}>
      <Assinatura nome={info?.nome} />
      <p>
        Versão {info?.versao ?? "…"}
        {info?.build ? ` · build ${info.build}` : ""}
      </p>
      <p>Guarda os saves dos seus jogos numa pasta de nuvem, sem perder o progresso.</p>
      <div className="campo">
        Atualizações
        {atualizacao ? (
          <>
            <p>
              A versão {atualizacao.versao} está disponível. O app baixa, instala e reabre.
            </p>
            <button className="btn primario" data-f disabled={instalando} onClick={() => void instalar()}>
              {instalando ? "Baixando e instalando…" : `Atualizar para ${atualizacao.versao}`}
            </button>
          </>
        ) : (
          <div className="linha">
            <span>{verificando ? "Procurando atualização…" : erro ? "Não foi possível verificar." : "Você está na versão mais recente."}</span>
            <button className="btn fraco" data-f disabled={verificando || instalando} onClick={() => void verificar()}>
              Verificar de novo
            </button>
          </div>
        )}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
      </div>
      <div className="campo">
        Registros de sincronização
        <div className="linha">
          <span>Se um save não sincronizar, estes arquivos mostram o que aconteceu.</span>
          <button
            className="btn fraco"
            data-f
            onClick={() => api.abrirPastaDeLogs().then(() => setErro(null), (e) => setErro(textoDoErro(e)))}
          >
            Abrir pasta dos registros
          </button>
        </div>
      </div>
      <p className="dica">
        O catálogo de caminhos de save vem do manifesto do projeto Ludusavi (licença MIT), de Matthew T. Kennerly.
      </p>
    </Dialog>
  );
}
