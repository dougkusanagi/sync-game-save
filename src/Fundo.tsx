import { useEffect, useState, type CSSProperties } from "react";
import type { Game } from "./api";
import { corDoFundo, tomDoLogo, veusDaArte } from "./cor";
import { useArte } from "./useCapa";

/** Lê os pontos de uma cópia pequena da imagem. Sem permissão para ler, devolve null. */
function lerPontos(src: string, largura: number, altura: number): Promise<Uint8ClampedArray | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => ok(null);
    img.onload = () => {
      try {
        const tela = document.createElement("canvas");
        tela.width = largura;
        tela.height = altura;
        const c = tela.getContext("2d");
        if (!c) return ok(null);
        c.imageSmoothingQuality = "high";
        c.drawImage(img, 0, 0, largura, altura);
        ok(c.getImageData(0, 0, largura, altura).data);
      } catch {
        ok(null);
      }
    };
    img.src = src;
  });
}

/** Cria um hook que resume uma imagem e guarda o resultado, para voltar a um jogo sem ler de novo. */
function criarLeitura<T>(largura: number, altura: number, resumir: (pontos: Uint8ClampedArray) => T) {
  const lidos = new Map<string, T>();
  return function useLeitura(src: string | null): T | null {
    const [valor, setValor] = useState<T | null>(null);
    useEffect(() => {
      let vivo = true;
      setValor(src ? (lidos.get(src) ?? null) : null);
      if (src && !lidos.has(src))
        void lerPontos(src, largura, altura).then((p) => {
          if (!p) return;
          const r = resumir(p);
          lidos.set(src, r);
          if (vivo) setValor(r);
        });
      return () => {
        vivo = false;
      };
    }, [src]);
    return valor;
  };
}

const useLeituraDaArte = criarLeitura(128, 48, (p) => ({ "--amb-cor": corDoFundo(p), ...veusDaArte(p, 128) }));

/** Cor do jogo e força do véu sobre a arte, em variáveis de CSS. O tema decide se a cor aparece escura ou clara. */
export function useAmbiente(src: string | null, reserva: string): CSSProperties {
  return (useLeituraDaArte(src) ?? { "--amb-cor": reserva }) as CSSProperties;
}

export const useTomDoLogo = criarLeitura(96, 48, tomDoLogo);

type Camada = { src: string; larga: boolean };

/** Devolve o valor quando ele para de mudar. Passando rápido pelos jogos, o app não carrega a arte de cada um. */
export function useRepouso<T>(valor: T, ms = 140): T {
  const [parado, setParado] = useState(valor);
  useEffect(() => {
    if (valor === parado) return;
    const t = window.setTimeout(() => setParado(valor), parado === null ? 0 : ms);
    return () => window.clearTimeout(t);
  }, [valor, parado, ms]);
  return parado;
}

/** Arte do jogo atrás da tela. A anterior só sai depois que a nova carrega, para a troca não piscar. */
export function Fundo({ jogo }: { jogo: Game | null }) {
  const hero = useArte(jogo, "hero");
  const capa = useArte(jogo, "header");
  const src = hero ?? capa;
  // Uma imagem que continua na tela não carrega de novo: por isso, guarda-se quais já carregaram.
  const [{ camadas, prontas }, setFundo] = useState<{ camadas: Camada[]; prontas: string[] }>({ camadas: [], prontas: [] });
  useEffect(() => {
    setFundo((f) => {
      if (!src) return { camadas: [], prontas: [] };
      const novas = [...f.camadas.filter((c) => c.src !== src).slice(-1), { src, larga: src === hero }];
      return { camadas: novas, prontas: f.prontas.filter((p) => novas.some((c) => c.src === p)) };
    });
  }, [src, hero]);
  const visivel = camadas.filter((c) => prontas.includes(c.src)).at(-1)?.src;
  const carregou = (s: string) => setFundo((f) => ({ ...f, prontas: [...f.prontas.filter((p) => p !== s), s] }));
  return (
    <>
      <div className="fundo-cor" aria-hidden="true" />
      <div className="fundo" aria-hidden="true">
        <div className="fundo-arte">
          {camadas.map((c) => (
            <img key={c.src} src={c.src} alt="" data-larga={c.larga || undefined} data-pronta={visivel === c.src || undefined} onLoad={() => carregou(c.src)} onError={() => carregou(c.src)} />
          ))}
        </div>
        <div className="fundo-veu" />
      </div>
    </>
  );
}
