import { Atalho } from "./Atalho";
import type { Game, Loja } from "./api";
import { Icone } from "./Icone";
import { NOME_LOJA } from "./lojas";

export type OrigemDoJogo = "pasta" | Loja["nome"];
export type PlataformaLib = "todas" | OrigemDoJogo;

export const NOME_PLATAFORMA: Record<PlataformaLib, string> = { todas: "Todos", ...NOME_LOJA, pasta: "Pasta" };

export const origemDe = (j: Pick<Game, "loja">): OrigemDoJogo => j.loja?.nome ?? "pasta";
export const daPlataforma = (jogos: Game[], p: PlataformaLib): Game[] => (p === "todas" ? jogos : jogos.filter((j) => origemDe(j) === p));

/** As plataformas que têm jogos. Com uma só, filtrar não muda nada e a lista vem vazia. */
export function plataformasCom(jogos: Game[]): PlataformaLib[] {
  const usadas = (["steam", "epic", "pasta"] as const).filter((p) => jogos.some((j) => origemDe(j) === p));
  return usadas.length > 1 ? ["todas", ...usadas] : [];
}

/** De onde veio o jogo: ícone e nome da loja, ou pasta. */
export function Origem({ jogo }: { jogo: Game }) {
  const o = origemDe(jogo);
  return (
    <span className="origem" data-origem={o}>
      <Icone nome={o === "pasta" ? "folder" : o} />
      <span>{NOME_PLATAFORMA[o]}</span>
    </span>
  );
}

/** Abas de plataforma. Z e X no teclado, ou LT e RT no controle, andam por elas. */
export function Plataformas({ jogos, valor, onMudar, teclas }: { jogos: Game[]; valor: PlataformaLib; onMudar: (p: PlataformaLib) => void; teclas: Record<string, string> }) {
  const lista = plataformasCom(jogos);
  if (lista.length === 0) return null;
  return (
    <div className="plataformas">
      <Atalho tecla={teclas.prevPlataforma} direcao="anterior" />
      <div className="plataformas-abas" role="tablist" aria-label="Plataforma">
        {lista.map((p) => (
          <button key={p} className="aba" role="tab" tabIndex={p === valor ? 0 : -1} aria-selected={p === valor} onClick={() => onMudar(p)}>
            {p !== "todas" && <Icone nome={p === "pasta" ? "folder" : p} />}
            <span>{NOME_PLATAFORMA[p]}</span>
            <small>{daPlataforma(jogos, p).length}</small>
          </button>
        ))}
      </div>
      <Atalho tecla={teclas.nextPlataforma} direcao="proxima" />
    </div>
  );
}
