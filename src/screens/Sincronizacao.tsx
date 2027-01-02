import { useEffect, useState } from "react";
import { api, textoDoErro, type Game } from "../api";
import { infoSync, precisaDeAtencao, type EstadoCard } from "../estadoSync";
import { haQuanto } from "../format";
import { Icone } from "../Icone";
import { nuvemDaLoja } from "../lojas";

/** Envio de todos os saves. Fica no App: continua mesmo com o menu fechado. */
export type Envio = { ocupado: boolean; resultados: Record<number, string> };

type Props = {
  jogos: Game[];
  estados: Record<number, EstadoCard>;
  envio: Envio;
  /** Por que os saves não estão saindo deste PC; vazio quando está tudo certo. */
  alerta: string;
  onEnviarTudo: () => void;
  onAbrir: (j: Game) => void;
  onClose: () => void;
};

/** Parte do menu: envia os saves deste PC e mostra o estado de cada jogo, com os que pedem atenção primeiro. */
export function Sincronizacao({ jogos, estados, envio, alerta, onEnviarTudo, onAbrir, onClose }: Props) {
  const [avisos, setAvisos] = useState<{ quando: number; texto: string }[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.avisos().then(setAvisos).catch(() => setAvisos([]));
  }, []);

  const comSave = jogos.filter((j) => j.save_paths.length > 0);
  const primeiro = comSave.filter((j) => estados[j.id] || precisaDeAtencao(j));
  const emDia = comSave.filter((j) => !primeiro.includes(j));

  async function voltarAoJogo(id: number) {
    setErro(null);
    try {
      if (await api.voltarAoJogo(id)) onClose();
      else setErro("Não achei a janela do jogo. Se ele está em tela cheia ou minimizado, use Alt+Tab.");
    } catch (e) {
      setErro(textoDoErro(e));
    }
  }

  const lista = (titulo: string, itens: Game[]) =>
    itens.length > 0 && (
      <section aria-label={titulo}>
        <h3>{titulo}</h3>
        <ul className="menu-lista">
          {itens.map((j) => {
            const s = infoSync(j, estados[j.id]);
            const aberto = estados[j.id] === "jogando";
            return (
              <li key={j.id}>
                <button className="menu-item" data-f onClick={() => (aberto ? void voltarAoJogo(j.id) : onAbrir(j))}>
                  <span className={`tone-${s.tom}`}>
                    <Icone nome={s.icone} />
                  </span>
                  <span className="menu-texto">
                    <span>{j.name}</span>
                    <small role={envio.resultados[j.id] ? "status" : undefined}>
                      {envio.resultados[j.id] ?? (s.tom === "ok" && !nuvemDaLoja(j) ? `Sincronizado ${haQuanto(j.last_sync_at)}` : s.rotulo)}
                    </small>
                  </span>
                  {aberto && <span className="menu-acao">Voltar ao jogo</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <div className="menu-secao">
      <button className="btn primario" data-f data-autofocus disabled={envio.ocupado || comSave.length === 0} onClick={onEnviarTudo}>
        <Icone nome="refresh" />
        <span>{envio.ocupado ? "Sincronizando…" : "Sincronizar tudo agora"}</span>
      </button>
      <p className="dica">
        {comSave.length === 0
          ? "Nenhum jogo com caminho de save ainda."
          : "Envia os saves que mudaram neste PC. Os de outros PCs chegam ao abrir cada jogo. Se os dois lados mudaram, a escolha é sua."}
      </p>
      {alerta && <p className="faixa">{alerta}</p>}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {lista("Precisam de atenção", primeiro)}
      {avisos.length > 0 && (
        <section aria-label="Avisos recentes">
          <h3>Avisos recentes</h3>
          <ul className="menu-avisos">
            {avisos.map((a, i) => (
              <li key={i}>
                <span>{a.texto}</span>
                <small>{haQuanto(a.quando)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lista("Em dia", emDia)}
    </div>
  );
}
