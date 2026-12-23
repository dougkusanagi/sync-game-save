// Listas e campos de texto usados pelo controle. O navegador só abre a lista nativa com o mouse, e o
// controle não digita: nos dois casos, o app abre um diálogo próprio e devolve o valor ao campo.
import { useState } from "react";
import { Dialog } from "../Dialog";
import { Icone } from "../Icone";
import { definirValor, LINHAS, semUltimo } from "../teclado";

const rotulo = (el: HTMLInputElement | HTMLSelectElement, padrao: string): string =>
  el.getAttribute("aria-label") ?? el.labels?.[0]?.firstChild?.textContent?.trim() ?? padrao;

export function EscolherOpcao({ lista, onClose }: { lista: HTMLSelectElement; onClose: () => void }) {
  return (
    <Dialog titulo={rotulo(lista, "Escolha uma opção")} onClose={onClose}>
      <div className="coluna opcoes-jogo">
        {[...lista.options].map((o) => (
          <button
            key={o.value}
            type="button"
            className="btn fraco"
            data-f
            data-autofocus={o.selected || undefined}
            aria-pressed={o.selected}
            disabled={o.disabled}
            onClick={() => {
              onClose();
              if (!o.selected) definirValor(lista, o.value);
            }}
          >
            <span className="opcao-marca">{o.selected && <Icone nome="check" />}</span>
            <span>{o.text}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function TecladoNaTela({ campo, onClose }: { campo: HTMLInputElement; onClose: () => void }) {
  const [texto, setTexto] = useState(campo.value);
  const [maiusculas, setMaiusculas] = useState(false);
  const mudar = (v: string) => {
    if (campo.maxLength >= 0 && v.length > campo.maxLength) return;
    definirValor(campo, v);
    // O campo pode recusar caracteres (ex.: só números): vale o que ele guardou.
    window.setTimeout(() => setTexto(campo.value), 0);
  };
  return (
    <Dialog titulo={rotulo(campo, "Digite o texto")} onClose={onClose}>
      <output className="teclado-texto" aria-live="polite">
        {campo.type === "password" ? "•".repeat(texto.length) : texto || " "}
      </output>
      <div className="teclado">
        {LINHAS.map((linha, i) => (
          <div key={linha} className="teclado-linha">
            {[...linha].map((c, j) => {
              const tecla = maiusculas ? c.toUpperCase() : c;
              return (
                <button key={c} type="button" className="btn fraco" data-f data-autofocus={(i === 1 && j === 0) || undefined} onClick={() => mudar(campo.value + tecla)}>
                  {tecla}
                </button>
              );
            })}
          </div>
        ))}
        <div className="teclado-linha">
          <button type="button" className="btn fraco" data-f aria-pressed={maiusculas} onClick={() => setMaiusculas((m) => !m)}>
            Maiúsculas
          </button>
          <button type="button" className="btn fraco" data-f onClick={() => mudar(`${campo.value} `)}>
            Espaço
          </button>
          <button type="button" className="btn fraco" data-f onClick={() => mudar(semUltimo(campo.value))}>
            Apagar
          </button>
          <button type="button" className="btn primario" data-f onClick={onClose}>
            Pronto
          </button>
        </div>
      </div>
    </Dialog>
  );
}
