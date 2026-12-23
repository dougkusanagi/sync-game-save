import { Dialog } from "../Dialog";
import { GLYPHS } from "../nav/input.js";

const COMANDOS: [string, string][] = [
  ["confirm", "Escolher"],
  ["back", "Voltar"],
  ["options", "Opções do jogo"],
  ["prevTab", "Seção anterior"],
  ["nextTab", "Próxima seção"],
  ["pageUp", "Voltar vários itens"],
  ["pageDown", "Avançar vários itens"],
  ["search", "Buscar jogo"],
  ["filter", "Filtros da biblioteca"],
  ["quick", "Central rápida"],
  ["help", "Comandos"],
];

export function Comandos({ dispositivo, onClose }: { dispositivo: "keyboard" | "xbox" | "ps"; onClose: () => void }) {
  const g = GLYPHS[dispositivo] as Record<string, string>;
  return (
    <Dialog titulo="Comandos" onClose={onClose}>
      <dl className="comandos">
        {COMANDOS.map(([acao, texto]) => (
          <div key={acao}>
            <dt>
              <kbd className="glyph">{g[acao]}</kbd>
            </dt>
            <dd>{texto}</dd>
          </div>
        ))}
      </dl>
      <div className="acoes">
        <button className="btn primario" data-f data-autofocus onClick={onClose}>
          Entendi
        </button>
      </div>
    </Dialog>
  );
}
