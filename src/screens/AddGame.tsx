import { useEffect, useRef, useState } from "react";
import { ImportarLojas } from "./ImportarLojas";
import { Varredura } from "./Varredura";
import { Dialog } from "../Dialog";
import { api, escolherArquivoExe, escolherArquivoSave, escolherPasta, textoDoErro, type Reconhecimento, type SaveCandidate, type SaveDescoberto } from "../api";
import { caminhoLegivel } from "../caminhos";
import { Icone } from "../Icone";
import { contagemDeArquivos } from "../format";

type Props = { catalogoPronto: boolean; onClose: () => void; onAdicionado: () => void };

type Item = SaveCandidate & { marcado: boolean };

const certeza = {
  High: "Reconheci este jogo. Confira os dados e adicione.",
  Low: "Encontrei um jogo parecido, mas não tenho certeza. Confira o nome e o save.",
  None: "Não conheço este jogo. Indique o executável e a pasta onde ele guarda o save.",
} as const;

/** Escolhe a pasta do jogo, mostra o que foi reconhecido e adiciona à biblioteca. */
export function AddGame({ catalogoPronto, onClose, onAdicionado }: Props) {
  const [varredura, setVarredura] = useState(false);
  const [lojas, setLojas] = useState(false);
  const [pastaJogo, setPastaJogo] = useState<string | null>(null);
  const [rec, setRec] = useState<Reconhecimento | null>(null);
  const [nome, setNome] = useState("");
  const [exe, setExe] = useState<string | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [descobrindo, setDescobrindo] = useState(false);
  const descobertaCancelada = useRef(false);
  const [erro, setErro] = useState<string | null>(null);
  const [catalogo, setCatalogo] = useState(catalogoPronto);

  useEffect(() => () => void (descobertaCancelada.current = true), []);

  async function escolherJogo() {
    setErro(null);
    const p = await escolherPasta("Escolha a pasta onde o jogo está instalado");
    if (!p) return;
    setOcupado(true);
    try {
      const r = await api.reconhecerPasta(p);
      setPastaJogo(p);
      setRec(r);
      setNome(r.name);
      setExe(r.exe);
      setItens(r.save_candidates.map((c) => ({ ...c, marcado: c.selected })));
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function escolherExecutavel() {
    setErro(null);
    const escolhido = await escolherArquivoExe("Escolha o executável do jogo");
    if (!escolhido) return;
    const separador = Math.max(escolhido.lastIndexOf("/"), escolhido.lastIndexOf("\\"));
    if (separador < 0) {
      setErro("Não consegui identificar a pasta deste executável. Escolha a pasta do jogo.");
      return;
    }
    const pasta = escolhido.slice(0, separador);
    setOcupado(true);
    try {
      const r = await api.reconhecerPasta(pasta);
      setPastaJogo(pasta);
      setRec(r);
      setNome(r.name);
      setExe(escolhido);
      setItens(r.save_candidates.map((c) => ({ ...c, marcado: c.selected })));
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function baixarCatalogo() {
    setOcupado(true);
    setErro(null);
    try {
      await api.atualizarCatalogo();
      setCatalogo(true);
      if (pastaJogo) await reconhecerDeNovo(pastaJogo);
    } catch (e) {
      setErro(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function reconhecerDeNovo(p: string) {
    const r = await api.reconhecerPasta(p);
    setRec(r);
    setNome(r.name);
    setExe(r.exe ?? exe);
    setItens(r.save_candidates.map((c) => ({ ...c, marcado: c.selected })));
  }

  async function outraPasta() {
    const p = await escolherPasta("Escolha a pasta onde o jogo guarda o save");
    if (!p) return;
    const logical = await api.converterCaminho(p, pastaJogo);
    setItens((atual) => (atual.some((i) => i.logical === logical) ? atual : [...atual, { logical, resolved: p, exists: true, files: 0, selected: true, marcado: true }]));
  }

  async function outroArquivo() {
    const p = await escolherArquivoSave("Escolha o arquivo de save do jogo");
    if (!p) return;
    const logical = await api.converterCaminho(p, pastaJogo);
    setItens((atual) => (atual.some((i) => i.logical === logical) ? atual : [...atual, { logical, resolved: p, exists: true, files: 1, selected: true, marcado: true }]));
  }

  async function trocarExe() {
    const e = await escolherArquivoExe("Escolha o executável do jogo");
    if (e) setExe(e);
  }

  /** Abre o jogo, espera fechar e compara as pastas comuns de save. Nada é salvado sozinho. */
  async function descobrir() {
    if (!exe || descobrindo) return;
    setErro(null);
    setDescobrindo(true);
    descobertaCancelada.current = false;
    try {
      await api.descobrirPastaSave(exe);
      if (descobertaCancelada.current) return;
      const c = await api.candidatosSave(exe);
      if (descobertaCancelada.current) return;
      if (c.length === 0) {
        setErro("Nenhum arquivo mudou nas pastas comuns de save. Jogue de novo, salve dentro do jogo e tente mais uma vez.");
        return;
      }
      setItens((atual) => mesclar(atual, c));
    } catch (e) {
      if (!descobertaCancelada.current) setErro(textoDoErro(e));
    } finally {
      setDescobrindo(false);
    }
  }

  function cancelarDescoberta() {
    descobertaCancelada.current = true;
    setDescobrindo(false);
  }

  function mesclar(atual: Item[], c: SaveDescoberto[]): Item[] {
    const informe = new Map(c.map((x) => [x.logical, x]));
    const mantidos: Item[] = atual.map((i) => {
      const d = informe.get(i.logical);
      informe.delete(i.logical);
      if (!d) return i;
      return { ...i, resolved: d.resolved || i.resolved, exists: true, files: Math.max(i.files, d.added + d.removed), bytes: d.bytes || i.bytes };
    });
    const novos = [...informe.values()].map((x, idx) => ({
      logical: x.logical,
      resolved: x.resolved,
      exists: true,
      files: x.added + x.removed,
      bytes: x.bytes,
      selected: idx === 0,
      marcado: idx === 0,
    }));
    return [...mantidos, ...novos];
  }

  async function adicionar() {
    if (!exe) return;
    setOcupado(true);
    setErro(null);
    try {
      await api.adicionarJogo({
        name: nome.trim(),
        exe,
        install_dir: pastaJogo,
        catalog_id: rec?.catalog_id ?? null,
        save_paths: itens.filter((i) => i.marcado).map((i) => i.logical),
      });
      onAdicionado();
    } catch (e) {
      setErro(textoDoErro(e));
      setOcupado(false);
    }
  }

  if (lojas) return <ImportarLojas onClose={onClose} onVoltar={() => setLojas(false)} onAdicionado={onAdicionado} />;
  if (varredura) return <Varredura onClose={onClose} onVoltar={() => setVarredura(false)} onAdicionado={onAdicionado} />;

  const semSave = itens.every((i) => !i.marcado);

  return (
    <Dialog titulo="Adicionar jogo" onClose={onClose} largo focoKey={rec ? "form" : "inicio"}>
      {!rec ? (
        <div className="coluna">
          <p className="dica">O app tenta descobrir o nome, o executável e onde o jogo guarda o save. Você confere tudo antes de adicionar.</p>
          <div className="escolhas">
            {(
              [
                ["library", "Importar da Steam e da Epic…", "Jogos já instalados por essas lojas.", () => setLojas(true)],
                ["folder", "Escolher pasta do jogo…", "Para um jogo já instalado.", escolherJogo],
                ["search", "Procurar jogos em uma pasta…", "Encontra vários de uma vez.", () => setVarredura(true)],
                ["file", "Escolher executável…", "Quando o app não acha o arquivo certo.", escolherExecutavel],
              ] as const
            ).map(([icone, titulo, detalhe, acao], i) => (
              <button key={icone} className="btn escolha" data-f data-autofocus={i === 0 || undefined} onClick={acao} disabled={ocupado}>
                <Icone nome={icone} />
                <strong>{titulo}</strong>
                <small>{detalhe}</small>
              </button>
            ))}
          </div>
          {ocupado && <p role="status">Procurando os dados do jogo…</p>}
        </div>
      ) : (
        <form
          className="coluna"
          onSubmit={(e) => {
            e.preventDefault();
            void adicionar();
          }}
        >
          <p className={`aviso-certeza ${rec.confidence.toLowerCase()}`}>{certeza[rec.confidence]}</p>
          {rec.has_registry && (
            <p className="caixa aviso" role="status">
              Este jogo também guarda dados no Registro do Windows. Essa parte ainda não é sincronizada pelo app.
            </p>
          )}
          {!catalogo && (
            <p className="dica">
              O catálogo de jogos ainda não foi baixado, por isso não sei onde este jogo guarda o save.{" "}
              <button type="button" className="btn fraco" data-f onClick={baixarCatalogo} disabled={ocupado}>
                Baixar catálogo
              </button>
            </p>
          )}
          <label className="campo">
            Nome do jogo
            <input data-f data-autofocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
          </label>
          <div className="campo">
            Executável
            <div className="linha">
              <code className="caminho" title={exe ?? ""}>
                {exe ?? "Nenhum executável encontrado"}
              </code>
              <button type="button" className="btn fraco" data-f onClick={trocarExe}>
                Trocar…
              </button>
            </div>
          </div>
          <fieldset className="campo">
            <legend>Caminhos de save</legend>
            {descobrindo ? (
              <div className="coluna" role="status" aria-live="polite">
                <p>
                  Estou comparando as pastas comuns de save antes e depois do jogo. Dentro dele, jogue e salve o progresso uma vez; depois feche o jogo e aguarde.
                </p>
                <div className="linha">
                  <button type="button" className="btn fraco" data-f onClick={cancelarDescoberta}>
                    Cancelar descoberta
                  </button>
                </div>
              </div>
            ) : (
              <>
                {itens.length === 0 && <p className="dica">Nenhuma pasta de save conhecida. Use “Adicionar outra pasta de save”, “Adicionar arquivo de save” ou “Descobrir onde o jogo salva”.</p>}
                {itens.map((i) => (
                  <label key={i.logical} className="opcao">
                    <input type="checkbox" data-f checked={i.marcado} onChange={(e) => setItens((l) => l.map((x) => (x.logical === i.logical ? { ...x, marcado: e.target.checked } : x)))} />
                    <span>
                      <code className="caminho" title={i.resolved}>{caminhoLegivel(i.logical)}</code>
                      <small>
                        {i.exists
                          ? i.files > 0
                            ? `Encontrada: ${contagemDeArquivos(i.files, i.bytes)}`
                            : "Encontrada"
                          : "Ainda não existe neste PC"}
                      </small>
                    </span>
                  </label>
                ))}
                <button type="button" className="btn fraco" data-f onClick={outraPasta}>
                  Adicionar outra pasta de save…
                </button>
                <button type="button" className="btn fraco" data-f onClick={outroArquivo}>
                  Adicionar arquivo de save…
                </button>
                <button
                  type="button"
                  className="btn fraco"
                  data-f
                  onClick={descobrir}
                  disabled={!exe || ocupado}
                  title={exe ? "Abre o jogo para descobrir onde ele guarda o save" : "Escolha o executável do jogo antes"}
                >
                  Descobrir onde o jogo salva…
                </button>
              </>
            )}
          </fieldset>
          {semSave && <p className="dica">Sem um caminho de save marcado, o jogo abre, mas o save não é sincronizado. Você pode indicar depois.</p>}
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <div className="acoes">
            <button type="button" className="btn fraco" data-f onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn primario" data-f disabled={ocupado || descobrindo || nome.trim() === "" || !exe}>
              {ocupado ? "Adicionando…" : "Adicionar jogo"}
            </button>
          </div>
        </form>
      )}
      {!rec && erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </Dialog>
  );
}
