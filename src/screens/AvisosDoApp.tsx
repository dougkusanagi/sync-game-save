import { useEffect, useState } from "react";
import type { Game, PartidaInterrompida } from "../api";
import { saveDaPartidaInterrompida } from "../estadoSync";
import { haQuanto } from "../format";

type Props = {
  partidas: PartidaInterrompida[];
  /** Por que os saves não estão saindo deste PC; vazio quando está tudo certo. */
  nuvem: string;
  jogos: Game[];
  onVer: (j: Game) => void;
  onDispensar: () => void;
};

/** Problemas que a pessoa precisa saber em qualquer tela. Um por vez: o da nuvem afeta todos os jogos. */
export function AvisosDoApp({ partidas, nuvem, jogos, onVer, onDispensar }: Props) {
  // Dispensado, o aviso da nuvem volta se o problema mudar ou na próxima abertura. O menu continua mostrando.
  const [visto, setVisto] = useState("");
  useEffect(() => {
    if (!nuvem) setVisto("");
  }, [nuvem]);

  if (nuvem && nuvem !== visto)
    return (
      <div className="faixa com-acoes" role="alert">
        <p>{nuvem}</p>
        <button className="btn fraco btn-pequeno" data-f onClick={() => setVisto(nuvem)}>
          Entendi
        </button>
      </div>
    );
  const [p, ...outras] = partidas;
  if (!p) return null;
  const jogo = jogos.find((j) => j.id === p.id);
  return (
    <div className="faixa com-acoes" role="status">
      <p>
        <strong>
          A partida de {p.nome}, iniciada {haQuanto(p.quando)}, não terminou pelo app.
        </strong>{" "}
        {saveDaPartidaInterrompida(jogo)}
        {outras.length > 0 && ` O mesmo aconteceu com ${outras.map((o) => o.nome).join(", ")}.`}
      </p>
      <div>
        {jogo && (
          <button className="btn btn-pequeno" data-f onClick={() => onVer(jogo)}>
            Ver o jogo
          </button>
        )}
        <button className="btn fraco btn-pequeno" data-f onClick={onDispensar}>
          Entendi
        </button>
      </div>
    </div>
  );
}
