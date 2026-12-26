import { useCallback, useEffect, useState } from "react";
import { Dialog } from "../Dialog";
import { api, textoDoErro, type JogoDaLoja, type JogosDasLojas, type Loja } from "../api";
import { caminhoLegivel } from "../caminhos";
import { textoDoEnvio } from "../estadoSync";
import { contagemDeArquivos } from "../format";
import { NOME_LOJA, opcoesDeNuvem } from "../lojas";

type Item = JogoDaLoja & { marcado: boolean; saves: string[]; feito?: string; erro?: string };
type Props = { onClose: () => void; onVoltar: () => void; onAdicionado: () => void };

const chave = (i: JogoDaLoja) => `${i.loja.nome}:${i.loja.id}`;

/** Um jogo fora do catálogo pode ser um programa comum da loja: não entra em "Marcar todos". */
const conhecido = (i: Item) => i.reconhecimento.catalog_id !== null || i.nuvem === "sim";

function resumo(i: Item): string {
  const nome = NOME_LOJA[i.loja.nome];
  if (i.loja.nuvem === "loja") {
    const copia = i.saves.length > 0 ? "o app guarda cópias" : "sem cópias do app: pasta do save desconhecida";
    return i.nuvem === "desconhecida" ? `Não sei se a ${nome} guarda este save; por segurança, o app não mexe nele` : `Save na nuvem da ${nome}; ${copia}`;
  }
  return i.saves.length > 0 ? "Save sincronizado pelo app" : "Falta indicar a pasta do save, em Editar jogo";
}

export function ImportarLojas({ onClose, onVoltar, onAdicionado }: Props) {
  const [dados, setDados] = useState<JogosDasLojas | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [filtro, setFiltro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [incluirOutros, setIncluirOutros] = useState(false);
  const [resultado, setResultado] = useState("");
  const [mudou, setMudou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const fechar = () => (ocupado ? undefined : mudou ? onAdicionado() : onClose());
  const mudar = (alvo: Item, fn: (i: Item) => Item) => setItens((l) => l.map((i) => (chave(i) === chave(alvo) ? fn(i) : i)));

  const procurar = useCallback(async () => {
    setErro(null);
    try {
      const r = await api.jogosDasLojas();
      setDados(r);
      setItens(r.jogos.map((j) => ({ ...j, marcado: false, saves: j.reconhecimento.save_candidates.filter((c) => c.selected).map((c) => c.logical) })));
    } catch (e) {
      setErro(textoDoErro(e));
    }
  }, []);

  useEffect(() => void procurar(), [procurar]);

  async function baixarCatalogo() {
    setOcupado(true);
    try {
      await api.atualizarCatalogo();
      await procurar();
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function importar(lote: Item[]) {
    if (ocupado) return;
    setOcupado(true);
    let adicionados = 0;
    for (const [indice, item] of lote.entries()) {
      setResultado(`Importando ${indice + 1} de ${lote.length} · ${item.reconhecimento.name}`);
      const { name, exe, catalog_id } = item.reconhecimento;
      if (!exe) continue;
      try {
        const id = await api.adicionarJogo({ name, exe, install_dir: item.pasta, catalog_id, save_paths: item.saves, loja: item.loja });
        adicionados++;
        setMudou(true);
        mudar(item, (i) => ({ ...i, marcado: false, erro: undefined, feito: "Adicionado." }));
        if (item.saves.length === 0) continue;
        // O jogo já entrou: uma falha na cópia aparece ao lado dele e não desfaz a importação.
        const texto = await api.primeiroBackup(id).then(textoDoEnvio).catch(textoDoErro);
        mudar(item, (i) => ({ ...i, feito: `Adicionado. ${texto}` }));
      } catch (e) {
        mudar(item, (i) => ({ ...i, erro: textoDoErro(e) }));
      }
    }
    const falhas = lote.length - adicionados;
    const mensagem = adicionados === 1 ? "1 jogo adicionado." : `${adicionados} jogos adicionados.`;
    setResultado(falhas ? `${mensagem} Confira os erros na lista e tente novamente.` : mensagem);
    setOcupado(false);
  }

  async function vincular(item: Item) {
    if (item.ja_na_biblioteca === null) return;
    setOcupado(true);
    try {
      await api.vincularLoja(item.ja_na_biblioteca, item.loja);
      setMudou(true);
      mudar(item, (i) => ({ ...i, vinculado: true, erro: undefined, feito: `Ligado à ${NOME_LOJA[i.loja.nome]}.` }));
    } catch (e) {
      mudar(item, (i) => ({ ...i, erro: textoDoErro(e) }));
    } finally {
      setOcupado(false);
    }
  }

  const busca = filtro.trim().toLocaleLowerCase("pt-BR");
  const visiveis = itens.filter((i) => i.reconhecimento.name.toLocaleLowerCase("pt-BR").includes(busca));
  const importavel = (i: Item) => i.ja_na_biblioteca === null && !i.feito && !!i.reconhecimento.exe;
  const alvos = visiveis.filter((i) => importavel(i) && conhecido(i));
  const todos = alvos.length > 0 && alvos.every((i) => i.marcado);
  const selecao = itens.filter((i) => importavel(i) && i.marcado);
  const outros = itens.filter((i) => importavel(i) && !conhecido(i)).length;
  const novos = itens.filter((i) => importavel(i) && (incluirOutros || conhecido(i)));
  const manual = selecao.length > 0 || busca !== "";
  const lote = manual ? selecao : novos;
  const total = lote.length === 1 ? "1 jogo" : `${lote.length} jogos`;
  const sincronizado = itens.length > 0 && itens.every((i) => i.vinculado || i.feito);
  const grupos: [string, string | null, Item[]][] = [
    ["Já estão na biblioteca", "Foram adicionados à mão. Ligue-os à loja para abrir por ela e não disputar o save com a nuvem dela.", visiveis.filter((i) => i.ja_na_biblioteca !== null && (!i.vinculado || i.feito))],
    ["Jogos", null, visiveis.filter((i) => i.ja_na_biblioteca === null && conhecido(i))],
    ["Não reconhecidos", "Não estão no catálogo. Podem ser jogos novos ou programas comuns.", visiveis.filter((i) => i.ja_na_biblioteca === null && !conhecido(i))],
  ];
  const ligados = itens.filter((i) => i.vinculado && !i.feito).length;
  const ausentes = dados?.lojas.filter((l) => !l.encontrada).map((l) => NOME_LOJA[l.loja]) ?? [];

  return (
    <Dialog titulo="Importar da Steam e da Epic" onClose={fechar} largo focoKey={dados ? "lista" : "inicio"}>
      <div className="coluna importar">
        {!dados && !erro && <p role="status">Procurando os jogos instalados… Na primeira vez, o app também prepara o catálogo, e isso pode levar um minuto.</p>}
        {erro && <p className="erro" role="alert">{erro}</p>}
        {dados && (
          <>
            {(resultado || mudou) && (
              <div className="importar-topo">
                {resultado && <p role="status">{resultado}</p>}
                {mudou && !ocupado && <button type="button" className="btn primario" data-f onClick={fechar}>Concluir</button>}
              </div>
            )}
            {sincronizado && !ocupado && <p>Todos os jogos instalados encontrados já estão na biblioteca.</p>}
            {!sincronizado && itens.length > 0 && (
              <p className="dica">Os jogos abrem pela loja. Se ela sincroniza o save, o app só guarda uma cópia.</p>
            )}
            {ausentes.length > 0 && <p className="dica">{ausentes.length === 2 ? "Não encontrei a Steam nem a Epic Games neste PC." : `Não encontrei a ${ausentes[0]} neste PC.`}</p>}
            {dados.lojas.map((l) => l.erro && <p key={l.loja} className="erro" role="alert">{l.erro}</p>)}
            {!dados.catalogo && (
              <p className="caixa aviso">
                O catálogo de jogos ainda não foi baixado, por isso não sei onde ficam os saves.{" "}
                <button type="button" className="btn fraco" data-f disabled={ocupado} onClick={() => void baixarCatalogo()}>{ocupado ? "Baixando…" : "Baixar catálogo"}</button>
              </p>
            )}
            {itens.length === 0 && ausentes.length < 2 && <p>Nenhum jogo instalado encontrado.</p>}
            {!sincronizado && itens.length > 0 && (
              <div className="importar-topo">
                {!manual && outros > 0 && (
                  <label className="opcao">
                    <input type="checkbox" data-f checked={incluirOutros} disabled={ocupado} onChange={(e) => setIncluirOutros(e.target.checked)} />
                    <span>Incluir não reconhecidos ({outros})<small>Podem incluir programas da Steam.</small></span>
                  </label>
                )}
                {(lote.length > 0 || ocupado) && (
                  <button type="button" className="btn primario" data-f data-autofocus disabled={ocupado} onClick={() => void importar(lote)}>
                    {ocupado ? "Aguarde…" : manual ? `Importar ${total}` : `Importar todos (${lote.length})`}
                  </button>
                )}
                <label className="campo">Procurar na lista<input data-f disabled={ocupado} value={filtro} onChange={(e) => setFiltro(e.target.value)} /></label>
                <label className="opcao">
                  <input type="checkbox" data-f checked={todos} disabled={ocupado || alvos.length === 0} onChange={(e) => { const m = e.target.checked; const ids = new Set(alvos.map(chave)); setItens((l) => l.map((i) => (ids.has(chave(i)) ? { ...i, marcado: m } : i))); }} />
                  <span>Marcar todos ({alvos.length})</span>
                </label>
              </div>
            )}
            {itens.length > 0 && visiveis.length === 0 && <p>Nenhum jogo da lista tem esse nome.</p>}
            {grupos.map(([titulo, dica, lista]) => lista.length > 0 && (
              <section key={titulo} className="coluna" aria-label={titulo}>
                <h3>{titulo}</h3>
                {dica && <small className="dica">{dica}</small>}
                <ul className="importar-lista">
                  {lista.map((i) => <Linha key={chave(i)} item={i} ocupado={ocupado} importavel={importavel(i)} mudar={(fn) => mudar(i, fn)} onVincular={() => void vincular(i)} />)}
                </ul>
              </section>
            ))}
            {!sincronizado && ligados > 0 && <p className="dica">{ligados === 1 ? "1 jogo já foi importado e não aparece aqui." : `${ligados} jogos já foram importados e não aparecem aqui.`}</p>}
          </>
        )}
        {!mudou && (
          <div className="acoes">
            <button type="button" className="btn fraco" data-f data-som="voltar" disabled={ocupado} onClick={onVoltar}>Voltar</button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function Linha({ item: i, ocupado, importavel, mudar, onVincular }: { item: Item; ocupado: boolean; importavel: boolean; mudar: (fn: (i: Item) => Item) => void; onVincular: () => void }) {
  const [aberto, setAberto] = useState(false);
  const nome = i.reconhecimento.name;
  const texto = (
    <span>
      <strong>{nome}</strong>
      <small>{NOME_LOJA[i.loja.nome]} · {resumo(i)}</small>
      {i.reconhecimento.has_registry && i.loja.nuvem === "app" && <small className="aviso">Parte do save fica no Registro do Windows, que o app não sincroniza.</small>}
      {!i.reconhecimento.exe && <small className="aviso">Não achei o executável; adicione este jogo pela pasta.</small>}
      {i.feito && <small role="status">{i.feito}</small>}
      {i.erro && <small className="erro" role="alert">{i.erro}</small>}
    </span>
  );
  return (
    <li>
      {i.ja_na_biblioteca !== null ? (
        <div className="opcao ligar">{texto}{!i.vinculado && <button type="button" className="btn fraco" data-f disabled={ocupado} aria-label={`Ligar ${nome} à ${NOME_LOJA[i.loja.nome]}`} onClick={onVincular}>Ligar à {NOME_LOJA[i.loja.nome]}</button>}</div>
      ) : (
        <label className="opcao">
          <input type="checkbox" data-f checked={i.marcado} disabled={ocupado || !importavel} onChange={(e) => { const m = e.target.checked; mudar((x) => ({ ...x, marcado: m })); }} />
          {texto}
        </label>
      )}
      {!i.feito && (
        <button type="button" className="btn fraco btn-pequeno" data-f aria-expanded={aberto} aria-label={`Opções do save de ${nome}`} onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Save…"}</button>
      )}
      {!i.feito && aberto && (
        <div className="coluna importar-save">
          <EscolhaDaNuvem nome={`nuvem-${chave(i)}`} loja={i.loja} desativado={ocupado} onMudar={(nuvem) => mudar((x) => ({ ...x, loja: { ...x.loja, nuvem } }))} />
          {i.ja_na_biblioteca === null && i.reconhecimento.save_candidates.map((c) => (
            <label className="opcao" key={c.logical}>
              <input type="checkbox" data-f checked={i.saves.includes(c.logical)} disabled={ocupado} onChange={(e) => { const m = e.target.checked; mudar((x) => ({ ...x, saves: m ? [...x.saves, c.logical] : x.saves.filter((s) => s !== c.logical) })); }} />
              <span><code className="caminho" title={c.resolved}>{caminhoLegivel(c.logical)}</code><small>{c.exists ? `Encontrado: ${contagemDeArquivos(c.files, c.bytes)}` : "Ainda não existe neste PC"}</small></span>
            </label>
          ))}
        </div>
      )}
    </li>
  );
}

/** Quem sincroniza o save de um jogo de loja. */
export function EscolhaDaNuvem({ nome, loja, desativado, onMudar }: { nome: string; loja: Loja; desativado?: boolean; onMudar: (nuvem: Loja["nuvem"]) => void }) {
  return (
    <fieldset className="campo" disabled={desativado}>
      <legend>Quem sincroniza o save</legend>
      {opcoesDeNuvem(loja.nome).map((o) => (
        <label className="opcao" key={o.valor}>
          <input type="radio" data-f name={nome} checked={loja.nuvem === o.valor} onChange={() => onMudar(o.valor)} />
          <span>{o.titulo}<small>{o.detalhe}</small></span>
        </label>
      ))}
    </fieldset>
  );
}
