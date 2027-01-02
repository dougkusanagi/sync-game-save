import type { Game, PartidaInterrompida } from "../api";
import { saveDaPartidaInterrompida } from "../estadoSync";
import { haQuanto } from "../format";

type Props = {
  partidas: PartidaInterrompida[];
  jogos: Game[];
  onVer: (j: Game) => void;
  onDispensar: () => void;
};

/** Problemas que a pessoa precisa saber em qualquer tela. */
export function AvisosDoApp({ partidas, jogos, onVer, onDispensar }: Props) {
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
