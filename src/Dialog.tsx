import { useEffect, useRef, type ReactNode } from "react";
import { Icone } from "./Icone";
import * as focus from "./nav/focus.js";
import { empilharVoltar } from "./voltar";

type Props = {
  titulo: string;
  onClose: () => void;
  /** Volta um passo dentro do diálogo. Sem ele, voltar fecha. */
  onVoltar?: () => void;
  children: ReactNode;
  /** Muda quando o conteúdo carrega, para o foco ir ao primeiro item. */
  focoKey?: unknown;
  largo?: boolean;
  /** Painel preso à direita da janela. */
  lateral?: boolean;
};

/** Camada modal: o foco fica dentro dela e volta ao botão de origem ao fechar. */
export function Dialog({ titulo, onClose, onVoltar, children, focoKey, largo, lateral }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const fechar = useRef(onClose);
  fechar.current = onVoltar ?? onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    focus.pushLayer(el, {});
    // O foco inicial vai para a primeira ação do conteúdo, não para o botão Fechar do topo.
    const corpo = el.querySelector(".dialogo-corpo");
    if (corpo) focus.focusFirst(corpo);
    const tirar = empilharVoltar(() => fechar.current());
    return () => {
      tirar();
      focus.popLayer();
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el) focus.focusFirst(el.querySelector(".dialogo-corpo") ?? el);
  }, [focoKey]);

  return (
    <div className={`veu${lateral ? " veu-lateral" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`dialogo${largo ? " largo" : ""}${lateral ? " lateral" : ""}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="dialogo-topo">
          {onVoltar && (
            <button className="btn fraco btn-fechar" data-f data-som="voltar" onClick={onVoltar} aria-label="Voltar" title="Voltar">
              <Icone nome="voltar" />
            </button>
          )}
          <h2>{titulo}</h2>
          <button className="btn fraco btn-fechar" data-f onClick={onClose} aria-label="Fechar" title="Fechar">
            <Icone nome="x" />
          </button>
        </header>
        <div className="dialogo-corpo">{children}</div>
      </div>
    </div>
  );
}
