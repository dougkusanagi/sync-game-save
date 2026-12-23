import { useEffect, useState } from "react";
import { Dialog } from "../Dialog";
import { api, textoDoErro, type Game } from "../api";
import { Icone } from "../Icone";
import { infoSync, textoDoEnvio, type EstadoCard } from "../estadoSync";
import { haQuanto } from "../format";
import { nuvemDaLoja } from "../lojas";
import { som } from "../som";
import { SomConfig } from "./Dialogos";

type Props = { jogos: Game[]; estados: Record<number, EstadoCard>; onClose: () => void; onMudou: () => void };

/** Central rápida: estado real de cada jogo, envio dos saves deste PC, volume e saída do app. */
export function Central({ jogos, estados, onClose, onMudou }: Props) {
  const [ocupado, setOcupado] = useState(false);
  const [resultados, setResultados] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<{ quando: number; texto: string }[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => { api.avisos().then(setAvisos).catch(() => setAvisos([])); }, []);
  const jogando = Object.values(estados).some(Boolean);
  const comSave = jogos.filter((j) => j.save_paths.length > 0);

  async function sincronizarTudo() {
    setOcupado(true);
    setResultados({});
    let tudoCerto = true;
    for (const j of comSave) {
      if (estados[j.id]) { setResultados((r) => ({ ...r, [j.id]: textoDoEnvio({ kind: "in_use" }) })); continue; }
      setResultados((r) => ({ ...r, [j.id]: "Enviando…" }));
      try {
        const r = await api.primeiroBackup(j.id);
        if (r.kind !== "created" && r.kind !== "already_synced" && r.kind !== "store_decides") tudoCerto = false;
        setResultados((m) => ({ ...m, [j.id]: textoDoEnvio(r) }));
      } catch (e) { tudoCerto = false; setResultados((m) => ({ ...m, [j.id]: textoDoErro(e) })); }
    }
    setOcupado(false);
    som.tocar(tudoCerto ? "sincronizado" : "aviso");
    onMudou();
  }

  async function voltar(id: number) {
    setAviso(null);
    try {
      const ok = await api.voltarAoJogo(id);
      if (ok) onClose();
      else setAviso("Não achei a janela do jogo. Se ele está em tela cheia ou minimizado, use Alt+Tab.");
    } catch (e) { setAviso(textoDoErro(e)); }
  }

  async function sair() {
    setErro(null);
    try { await api.sairDoApp(); } catch (e) { setErro(textoDoErro(e)); }
  }

  return <Dialog titulo="Central rápida" onClose={onClose} largo>
    <div className="coluna">
      <section className="coluna" aria-label="Estado dos jogos">
        <h3>Jogos</h3>
        {comSave.length === 0 && <p>Nenhum jogo com caminho de save ainda.</p>}
        <ul className="lista-central lista-jogos">
          {comSave.map((j) => {
            const s = infoSync(j, estados[j.id]);
            return <li key={j.id}>
              <span className={`tone-${s.tom}`}><Icone nome={s.icone} /></span>
              <span className="central-jogo">
                <strong>{j.name}</strong>
                <small>{s.tom === "ok" && !nuvemDaLoja(j) ? `Sincronizado ${haQuanto(j.last_sync_at)}` : s.rotulo}</small>
                {resultados[j.id] && <small role="status">{resultados[j.id]}</small>}
              </span>
              {estados[j.id] === "jogando" && <button className="btn fraco btn-pequeno" data-f onClick={() => void voltar(j.id)}>Voltar ao jogo</button>}
            </li>;
          })}
        </ul>
        <button className="btn primario" data-f data-autofocus disabled={ocupado || comSave.length === 0} onClick={() => void sincronizarTudo()}>{ocupado ? "Sincronizando…" : "Sincronizar tudo agora"}</button>
        <small className="dica">Envia para a pasta de sincronização os saves que mudaram neste PC. Versões de outros PCs são recebidas ao abrir cada jogo. Nunca troca um save sozinho: se os dois lados mudaram, a escolha é sua.</small>
      </section>
      {aviso && <p className="erro" role="status">{aviso}</p>}
      <section className="coluna" aria-label="Avisos recentes">
        <h3>Avisos recentes</h3>
        {avisos.length === 0 ? <p>Nenhum aviso desde que o app abriu.</p> : <ul className="lista-central">
          {avisos.map((a, i) => <li key={i}><small>{haQuanto(a.quando)}</small><span>{a.texto}</span></li>)}
        </ul>}
      </section>
      <SomConfig />
      <section className="coluna">
        <h3>Aplicativo</h3>
        <button className="btn fraco" data-f disabled={jogando || ocupado} onClick={() => void sair()}>Sair do app</button>
        {jogando && <small>Feche o jogo e espere o save ser enviado antes de sair.</small>}
        {erro && <p className="erro" role="alert">{erro}</p>}
      </section>
    </div>
  </Dialog>;
}
