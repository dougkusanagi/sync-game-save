import type { Tema, Temas } from "./api";

const aplicadas = new Set<string>();

/** Troca os tokens do tema atual no elemento raiz. Tokens de fora de `--sgs-` são ignorados. */
export function aplicarTema(tema: Tema | null): void {
  const raiz = document.documentElement;
  for (const chave of aplicadas) raiz.style.removeProperty(chave);
  aplicadas.clear();
  raiz.dataset.tema = tema?.id ?? "";
  if (!tema) return;
  for (const [chave, valor] of Object.entries(tema.tokens)) {
    if (!chave.startsWith("--sgs-")) continue;
    raiz.style.setProperty(chave, valor);
    aplicadas.add(chave);
  }
}

/** Troca o tema revelando o novo num círculo que nasce no botão clicado. */
export function revelarTema(tema: Tema | null, origem?: Element | null): void {
  const parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!origem || parado || !document.startViewTransition) return aplicarTema(tema);
  const r = origem.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const raio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const troca = document.startViewTransition(() => aplicarTema(tema));
  troca.ready
    .then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${raio}px at ${x}px ${y}px)`] }, { duration: 420, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }))
    .catch(() => {});
}

export function acharTema(lista: Temas | null): Tema | null {
  return lista?.temas.find((t) => t.id === lista.atual) ?? null;
}
