/** Teclas do teclado na tela, por linha. Maiúsculas trocam só as letras. */
export const LINHAS = ["1234567890", "qwertyuiop", "asdfghjklç", "zxcvbnm-_."];

/** Muda o valor de um campo como se o usuário o tivesse editado, para o React perceber. */
export function definirValor(el: HTMLInputElement | HTMLSelectElement, valor: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, valor);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

/** Apaga o último caractere visível, sem cortar um emoji ao meio. */
export const semUltimo = (texto: string): string => [...texto].slice(0, -1).join("");
