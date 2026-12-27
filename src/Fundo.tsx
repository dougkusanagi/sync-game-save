import { useEffect, useState } from "react";
import type { Game } from "./api";
import { corDoFundo } from "./cor";
import { useArte } from "./useCapa";

const cores = new Map<string, string>();

/** Lê a cor principal da arte, numa cópia minúscula. Sem permissão para ler os pontos, fica a cor do nome. */
function lerCor(src: string): Promise<string | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => ok(null);
    img.onload = () => {
      try {
        const tela = document.createElement("canvas");
        tela.width = 32;
        tela.height = 12;
        const c = tela.getContext("2d");
        if (!c) return ok(null);
        c.drawImage(img, 0, 0, 32, 12);
        ok(corDoFundo(c.getImageData(0, 0, 32, 12).data));
      } catch {
        ok(null);
      }
    };
    img.src = src;
  });
}

/** Cor do jogo, que pinta a tela inteira. O tema decide se ela aparece escura ou clara. */
export function useCorDoJogo(src: string | null, reserva: string): string {
  const [cor, setCor] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setCor(src ? (cores.get(src) ?? null) : null);
    if (src && !cores.has(src))
      void lerCor(src).then((c) => {
        if (c) cores.set(src, c);
        if (vivo) setCor(c);
      });
    return () => {
      vivo = false;
    };
  }, [src]);
  return cor ?? reserva;
}

type Camada = { src: string; larga: boolean };

/** Arte do jogo atrás da tela. A anterior só sai depois que a nova carrega, para a troca não piscar. */
export function Fundo({ jogo }: { jogo: Game | null }) {
  const hero = useArte(jogo, "hero");
  const capa = useArte(jogo, "header");
  const src = hero ?? capa;
  const [camadas, setCamadas] = useState<Camada[]>([]);
  const [pronta, setPronta] = useState<string | null>(null);
  useEffect(() => {
    if (!src) {
      setCamadas([]);
      setPronta(null);
      return;
    }
    setCamadas((l) => [...l.filter((c) => c.src !== src).slice(-1), { src, larga: src === hero }]);
  }, [src, hero]);
  return (
    <div className="fundo" aria-hidden="true">
      <div className="fundo-arte">
        {camadas.map((c) => (
          <img key={c.src} src={c.src} alt="" data-larga={c.larga || undefined} data-pronta={pronta === c.src || undefined} onLoad={() => setPronta(c.src)} />
        ))}
      </div>
      <div className="fundo-veu" />
    </div>
  );
}
