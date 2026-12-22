/** Símbolo da marca: duas fitas que passam o save de um PC para o outro e formam um S. Mesma geometria de assets/icon.svg. */
export function Marca({ className = "marca-simbolo" }: { className?: string }) {
  return (
    <svg className={className} viewBox="140 184 744 656" aria-hidden="true">
      <path fill="var(--sgs-marca-a)" d="M884 184 744 354H420L342 434H588L434 590H142V432L390 184Z" />
      <path fill="var(--sgs-marca-b)" d="M140 840 280 670H604L682 590H432L586 434H882V592L634 840Z" />
    </svg>
  );
}

/** Símbolo com o nome do app. */
export function Assinatura({ nome = "Sync Game Save" }: { nome?: string }) {
  return (
    <div className="assinatura">
      <Marca />
      <span>{nome}</span>
    </div>
  );
}
