import { Atalho } from "../Atalho";
import { Icone } from "../Icone";

/** Busca do topo, igual no Início e na Biblioteca. O atalho some enquanto há texto. */
export function Busca({ valor, tecla, onMudar }: { valor: string; tecla: string; onMudar: (v: string) => void }) {
  return (
    <div className="topo-meio">
      <label className="busca">
        <Icone nome="search" />
        <input data-f type="text" autoComplete="off" spellCheck={false} placeholder="Buscar jogo" aria-label="Buscar jogo pelo nome" value={valor} onChange={(e) => onMudar(e.target.value)} />
        {valor === "" && <Atalho tecla={tecla} mudo />}
      </label>
    </div>
  );
}
