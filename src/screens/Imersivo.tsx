import { Atalho } from "../Atalho";
import { useEffect, useState } from "react";
import type { Game } from "../api";
import { Dialog } from "../Dialog";
import { GLYPHS } from "../nav/input.js";
import { useArte } from "../useCapa";

/** Tempo sem uso até a tela de descanso. `?descanso=` encurta nos testes do navegador. */
export const ESPERA_DESCANSO = Number(new URLSearchParams(location.search).get("descanso")) || 90_000;

/** Verdadeiro depois de um tempo sem teclado, mouse ou controle. O controle chama `acordar`. */
export function useDescanso(ativo: boolean): [boolean, () => boolean] {
  const [parado, setParado] = useState(false);
  const [mexeu, setMexeu] = useState(0);
  useEffect(() => {
    setParado(false);
    if (!ativo) return;
    const t = window.setTimeout(() => setParado(true), ESPERA_DESCANSO);
    return () => window.clearTimeout(t);
  }, [ativo, mexeu]);
  useEffect(() => {
    if (!ativo) return;
    let ultimo = 0;
    const usar = (e: Event) => {
      // Um navegador pode mandar movimento sem o mouse sair do lugar quando a tela muda.
      if (e instanceof PointerEvent && e.type === "pointermove" && !e.movementX && !e.movementY) return;
      if (e.timeStamp - ultimo < 1000 && !parado) return;
      ultimo = e.timeStamp;
      setMexeu((n) => n + 1);
    };
    const eventos = ["pointermove", "pointerdown", "wheel", "keydown"] as const;
    for (const n of eventos) window.addEventListener(n, usar, { passive: true });
    return () => {
      for (const n of eventos) window.removeEventListener(n, usar);
    };
  }, [ativo, parado]);
  return [
    ativo && parado,
    () => {
      setMexeu((n) => n + 1);
      return ativo && parado;
    },
  ];
}

/** Só a arte, o jogo em destaque e o relógio. Qualquer botão volta ao app, sem acionar nada. */
export function Descanso({ jogo, agora }: { jogo: Game | null; agora: Date }) {
  const logo = useArte(jogo, "logo");
  return (
    <div className="descanso" role="status" aria-label="Tela de descanso. Pressione qualquer botão para voltar.">
      <div className="descanso-hora">
        <strong>{agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</strong>
        <span>{agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
      </div>
      {jogo && (logo ? <img src={logo} alt={jogo.name} /> : <p>{jogo.name}</p>)}
    </div>
  );
}

const COMANDOS: [string, string][] = [
  ["confirm", "Escolher"],
  ["back", "Voltar"],
  ["options", "Detalhes do jogo"],
  ["prevTab", "Tela anterior"],
  ["nextTab", "Próxima tela"],
  ["prevPlataforma", "Aba anterior da lista"],
  ["nextPlataforma", "Próxima aba da lista"],
  ["pageUp", "Voltar vários itens"],
  ["pageDown", "Avançar vários itens"],
  ["details", "Versões do save"],
  ["search", "Buscar jogo"],
  ["filter", "Ordenar a lista"],
  ["quick", "Abrir ou fechar o menu"],
  ["menu", "Entrar ou sair da tela cheia"],
  ["help", "Comandos"],
];

export function Comandos({ dispositivo, onClose }: { dispositivo: "keyboard" | "xbox" | "ps"; onClose: () => void }) {
  const g = GLYPHS[dispositivo] as Record<string, string>;
  return (
    <Dialog titulo="Comandos" onClose={onClose}>
      <dl className="comandos">
        {COMANDOS.filter(([acao]) => g[acao]).map(([acao, texto]) => (
          <div key={acao}>
            <dt>
              <Atalho tecla={g[acao]} />
            </dt>
            <dd>{texto}</dd>
          </div>
        ))}
      </dl>
      <div className="acoes">
        <button className="btn primario" data-f data-autofocus onClick={onClose}>
          Entendi
        </button>
      </div>
    </Dialog>
  );
}
