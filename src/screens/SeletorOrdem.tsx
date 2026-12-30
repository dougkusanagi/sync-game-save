import { ORDENS, type OrdemLib } from "../ordem";

export function SeletorOrdem({ tecla, ordem, onOrdem }: { tecla: string; ordem: OrdemLib; onOrdem: (o: OrdemLib) => void }) {
  return (
    <label className="lib-ordem">
      <kbd className="glyph" aria-hidden="true">{tecla}</kbd>
      <span>Ordenar por</span>
      <select data-f data-libtab="ordem" aria-label="Ordenar por" value={ordem} onChange={(e) => onOrdem(e.target.value as OrdemLib)}>
        {ORDENS.map(([v, rotulo]) => (
          <option key={v} value={v}>
            {rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}
