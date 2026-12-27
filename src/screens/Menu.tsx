import { Dialog } from "../Dialog";
import { Icone } from "../Icone";

export type ItemDoMenu = { icone: string; texto: string; tecla?: string; acao: (origem: Element) => void; separar?: boolean };

/** Tudo o que não é jogar: fica fora da tela até a pessoa pedir. */
export function Menu({ itens, pc, onClose }: { itens: ItemDoMenu[]; pc: string; onClose: () => void }) {
  return (
    <Dialog titulo="Menu" onClose={onClose} lateral>
      <ul className="menu-lista">
        {itens.map((i) => (
          <li key={i.texto} data-separar={i.separar || undefined}>
            <button className="menu-item" data-f onClick={(e) => i.acao(e.currentTarget)}>
              <Icone nome={i.icone} />
              <span>{i.texto}</span>
              {i.tecla && <kbd className="glyph" aria-hidden="true">{i.tecla}</kbd>}
            </button>
          </li>
        ))}
      </ul>
      <p className="menu-pc" title="Este computador">
        <Icone nome="monitor" />
        <span>{pc}</span>
      </p>
    </Dialog>
  );
}
