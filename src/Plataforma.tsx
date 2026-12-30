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

export type Aba<T extends string> = { id: T; nome: string; total: number; icone?: string };

/** Abas que filtram a lista da tela. Z e X no teclado, ou LT e RT no controle, andam por elas. */
export function Abas<T extends string>({ rotulo, abas, valor, onMudar, teclas }: { rotulo: string; abas: Aba<T>[]; valor: T; onMudar: (v: T) => void; teclas: Record<string, string> }) {
  return (
    <div className="plataformas">
      <Atalho tecla={teclas.prevPlataforma} direcao="anterior" />
      <div className="plataformas-abas" role="tablist" aria-label={rotulo}>
        {abas.map((a) => (
          <button key={a.id} className="aba" role="tab" tabIndex={a.id === valor ? 0 : -1} aria-selected={a.id === valor} onClick={() => onMudar(a.id)}>
            {a.icone && <Icone nome={a.icone} />}
            <span>{a.nome}</span>
            <small>{a.total}</small>
          </button>
        ))}
      </div>
      <Atalho tecla={teclas.nextPlataforma} direcao="proxima" />
    </div>
  );
}

export function Plataformas({ jogos, valor, onMudar, teclas }: { jogos: Game[]; valor: PlataformaLib; onMudar: (p: PlataformaLib) => void; teclas: Record<string, string> }) {
  const lista = plataformasCom(jogos);
  if (lista.length === 0) return null;
  const abas = lista.map((p) => ({ id: p, nome: NOME_PLATAFORMA[p], total: daPlataforma(jogos, p).length, icone: p === "todas" ? undefined : p === "pasta" ? "folder" : p }));
  return <Abas rotulo="Plataforma" abas={abas} valor={valor} onMudar={onMudar} teclas={teclas} />;
}
