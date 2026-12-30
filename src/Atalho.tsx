/** Tecla ou botão de um comando. `mudo`: só visual, quando fica dentro do próprio controle que ele aciona. */
export function Atalho({ tecla, direcao, mudo }: { tecla: string; direcao?: "anterior" | "proxima"; mudo?: boolean }) {
  return (
    <kbd className="glyph" data-direcao={direcao} aria-hidden={direcao || mudo ? true : undefined}>
      {tecla === "⧉" ? (
        <svg width="1.2em" height="1.2em" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" role="img" aria-label="Exibir">
          <path d="M5 13H2V3h11v3" />
          <rect x="7" y="7" width="11" height="10" rx="1" />
        </svg>
      ) : tecla}
    </kbd>
  );
}
