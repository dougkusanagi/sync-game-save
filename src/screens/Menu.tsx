import { useState, type ReactNode } from "react";
import { Atalho } from "../Atalho";
import { Dialog } from "../Dialog";
import { Icone } from "../Icone";

export type SecaoDoMenu = "sincronizacao" | "som";

export type ItemDoMenu = {
  icone: string;
  texto: string;
  detalhe?: string;
  tecla?: string;
  separar?: boolean;
  desligado?: boolean;
} & ({ acao: (origem: Element) => void } | { secao: SecaoDoMenu });

type Props = {
  itens: ItemDoMenu[];
  pc: string;
  /** Abre direto numa parte do menu. Nesse caso, voltar fecha o menu. */
  inicial?: SecaoDoMenu;
  conteudo: Record<SecaoDoMenu, ReactNode>;
  onClose: () => void;
};

/** Tudo o que não é jogar: fica fora da tela até a pessoa pedir. As partes abrem no mesmo painel. */
export function Menu({ itens, pc, inicial, conteudo, onClose }: Props) {
  const [secao, setSecao] = useState<SecaoDoMenu | null>(inicial ?? null);
  // Ao voltar de uma parte, o foco cai no item que a abriu.
  const [ultima, setUltima] = useState<SecaoDoMenu | null>(null);
  const item = itens.find((i) => "secao" in i && i.secao === secao);
  return (
    <Dialog titulo={item?.texto ?? "Menu"} onClose={onClose} onVoltar={secao && !inicial ? () => setSecao(null) : undefined} focoKey={secao} lateral>
      {secao ? (
        conteudo[secao]
      ) : (
        <>
          <ul className="menu-lista">
            {itens.map((i) => (
              <li key={i.texto} data-separar={i.separar || undefined}>
                <button
                  className="menu-item"
                  data-f
                  data-autofocus={("secao" in i && i.secao === ultima) || undefined}
                  disabled={i.desligado}
                  onClick={(e) => {
                    if ("acao" in i) return i.acao(e.currentTarget);
                    setUltima(i.secao);
                    setSecao(i.secao);
                  }}
                >
                  <Icone nome={i.icone} />
                  <span className="menu-texto">
                    <span>{i.texto}</span>
                    {i.detalhe && <small>{i.detalhe}</small>}
                  </span>
                  {i.tecla && <Atalho tecla={i.tecla} mudo />}
                  {"secao" in i && <Icone nome="avancar" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="menu-pc" title="Este computador">
            <Icone nome="monitor" />
            <span>{pc}</span>
          </p>
        </>
      )}
    </Dialog>
  );
}
