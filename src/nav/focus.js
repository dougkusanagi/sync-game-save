// Motor de navegação espacial.
// - Elementos focáveis têm [data-f]; grupos ([data-group]) lembram o último item.
// - Só o elemento do topo da pilha de camadas (tela base ou overlay) recebe foco.
// - O mouse foca ao passar por cima; Tab também funciona (focusin).

let base = null;
let cur = null;
let mouse = false;
const layers = [];
const memory = new WeakMap();

export const reducedMotion = () =>
	document.documentElement.dataset.motion === "reduced" ||
	(document.documentElement.dataset.motion !== "full" &&
		matchMedia("(prefers-reduced-motion: reduce)").matches);

export function init(baseEl) {
	base = baseEl;
	document.addEventListener("focusin", (e) => {
		const el = e.target.closest?.("[data-f]");
		if (el && el !== cur && scope().contains(el)) focus(el, { scroll: false });
	});
	let lastX = -1;
	let lastY = -1;
	document.addEventListener("pointermove", (e) => {
		if (e.pointerType !== "mouse" || (e.clientX === lastX && e.clientY === lastY)) return;
		lastX = e.clientX;
		lastY = e.clientY;
		const el = e.target.closest?.("[data-f]");
		if (el && el !== cur && scope().contains(el) && !el.matches("input") && !digitando()) focus(el, { scroll: false, porMouse: true });
	});
}

/** O foco atual veio de passar o mouse. Serve para o mouse não escolher coisas só por passar por cima. */
export const peloMouse = () => mouse;

export const scope = () => layers.at(-1)?.el ?? base;
export const current = () => cur;

function visible(el) {
	if (el.closest("[hidden]")) return false;
	const r = el.getBoundingClientRect();
	return r.width > 0 && r.height > 0;
}

/** Enquanto a pessoa digita, passar o mouse por um botão não pode tirar o cursor do campo. */
const digitando = () => document.activeElement?.matches("input[type=text], input[type=password], input:not([type])");

const groupOf = (el) => el.closest("[data-group]");

export function focusables(root = scope()) {
	return [...root.querySelectorAll("[data-f]")].filter((el) => visible(el) && !el.matches(":disabled"));
}

export function focus(el, { scroll = true, porMouse = false } = {}) {
	if (!el) return;
	mouse = porMouse;
	if (cur && cur !== el) cur.classList.remove("is-focused");
	cur = el;
	// O destaque forte é para quem navega sem mouse; com o mouse, basta o :hover.
	el.classList.toggle("is-focused", !porMouse);
	if (document.activeElement !== el) el.focus({ preventScroll: true });
	const g = groupOf(el);
	if (g) memory.set(g, el);
	if (scroll) scrollTo(el);
	document.dispatchEvent(new CustomEvent("sgs:focus", { detail: el }));
}

export function focusFirst(root = scope()) {
	const auto = focusables(root).find((e) => e.hasAttribute("data-autofocus"));
	focus(auto ?? focusables(root)[0]);
}

/** Foca o último item lembrado do grupo, ou o primeiro. */
export function focusGroup(group) {
	if (!group) return;
	const m = memory.get(group);
	focus(m && group.contains(m) && visible(m) ? m : focusables(group)[0]);
}

function scrollTo(el) {
	const behavior = reducedMotion() ? "auto" : "smooth";
	const shelf = el.closest('[data-scroll="x"]');
	if (shelf) {
		const pad = Number.parseFloat(getComputedStyle(shelf).paddingLeft) || 0;
		shelf.scrollTo({ left: Math.max(0, el.offsetLeft - pad), behavior });
		return;
	}
	el.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
}

function gap(a1, a2, b1, b2) {
	if (b2 < a1) return a1 - b2;
	if (b1 > a2) return b1 - a2;
	return 0;
}

function score(a, b, dir) {
	const acx = (a.left + a.right) / 2;
	const acy = (a.top + a.bottom) / 2;
	const bcx = (b.left + b.right) / 2;
	const bcy = (b.top + b.bottom) / 2;
	let primary;
	let ortho;
	let off;
	switch (dir) {
		case "right":
			if (bcx <= acx + 1 || b.left < a.left + 1) return Number.POSITIVE_INFINITY;
			primary = Math.max(0, b.left - a.right);
			ortho = gap(a.top, a.bottom, b.top, b.bottom);
			off = Math.abs(bcy - acy);
			break;
		case "left":
			if (bcx >= acx - 1 || b.right > a.right - 1) return Number.POSITIVE_INFINITY;
			primary = Math.max(0, a.left - b.right);
			ortho = gap(a.top, a.bottom, b.top, b.bottom);
			off = Math.abs(bcy - acy);
			break;
		case "down":
			if (bcy <= acy + 1 || b.top < a.top + 1) return Number.POSITIVE_INFINITY;
			primary = Math.max(0, b.top - a.bottom);
			ortho = gap(a.left, a.right, b.left, b.right);
			off = Math.abs(bcx - acx);
			break;
		default:
			if (bcy >= acy - 1 || b.bottom > a.bottom - 1) return Number.POSITIVE_INFINITY;
			primary = Math.max(0, a.top - b.bottom);
			ortho = gap(a.left, a.right, b.left, b.right);
			off = Math.abs(bcx - acx);
	}
	return primary + ortho * 4 + off * 0.2;
}

/**
 * Uma linha ([data-linha]) entre a origem e o destino de um salto vertical. Sem isto, um controle no canto
 * da linha ficaria inacessível: o salto escolhe o que está logo acima ou abaixo.
 */
function linhaNoCaminho(a, best, dir) {
	if (dir !== "up" && dir !== "down") return null;
	const g = groupOf(cur);
	// Dentro de uma grade que rola, a próxima fileira pode estar escondida atrás da linha.
	if (best && g && g === groupOf(best)) return null;
	const sinal = dir === "up" ? -1 : 1;
	const centro = (r) => (r.top + r.bottom) / 2;
	const distancia = (el) => (centro(el.getBoundingClientRect()) - centro(a)) * sinal;
	const limite = best ? distancia(best) : Number.POSITIVE_INFINITY;
	return [...scope().querySelectorAll("[data-linha]")]
		.filter((l) => !l.contains(cur) && !l.contains(best) && visible(l) && focusables(l).length > 0)
		.map((l) => [distancia(l), l])
		.filter(([d]) => d > 1 && d < limite)
		.sort((x, y) => x[0] - y[0])[0]?.[1];
}

/** Move o foco na direção pedida. Devolve false se não houver destino. */
export function move(dir) {
	const sc = scope();
	if (!cur || !sc.contains(cur) || !visible(cur)) {
		focusFirst(sc);
		return true;
	}
	const a = cur.getBoundingClientRect();
	let best = null;
	let bestScore = Number.POSITIVE_INFINITY;
	// Para os lados, o foco não sai da linha: o vizinho dela pode perder para um controle mais perto na diagonal.
	const daLinha = dir === "left" || dir === "right" ? cur.closest("[data-linha]") : null;
	for (const el of focusables(daLinha ?? sc)) {
		if (el === cur) continue;
		const s = score(a, el.getBoundingClientRect(), dir);
		if (s < bestScore) {
			bestScore = s;
			best = el;
		}
	}
	const linha = linhaNoCaminho(a, best, dir);
	if (linha) {
		const longe = (el) => {
			const r = el.getBoundingClientRect();
			return gap(a.left, a.right, r.left, r.right);
		};
		focus(focusables(linha).reduce((x, y) => (longe(y) < longe(x) ? y : x)));
		return true;
	}
	if (!best) return false;
	const g = groupOf(best);
	if (g && g !== groupOf(cur) && !g.hasAttribute("data-nomem")) {
		const m = memory.get(g);
		if (m && m !== best && g.contains(m) && visible(m) && score(a, m.getBoundingClientRect(), dir) < Number.POSITIVE_INFINITY) best = m;
	}
	focus(best);
	return true;
}

/** Anda vários itens de uma vez: na horizontal dentro de uma faixa, na vertical no resto. */
export function page(sentido) {
	const faixa = cur?.closest('[data-scroll="x"]');
	const dir = faixa ? (sentido < 0 ? "left" : "right") : sentido < 0 ? "up" : "down";
	let andou = false;
	for (let i = 0; i < 4; i++) {
		// Na faixa, o salto para na ponta dela em vez de pular para outra parte da tela.
		const antes = cur;
		if (!move(dir)) break;
		if (faixa && !faixa.contains(cur)) {
			focus(antes);
			break;
		}
		andou = true;
	}
	return andou;
}

// Seletor que reencontra o "mesmo" elemento depois que a tela for redesenhada.
const KEY_ATTRS = ["game", "rail", "section", "libtab", "action", "click", "toggle"];
function keyOf(el) {
	if (!el) return null;
	if (el.id) return `#${CSS.escape(el.id)}`;
	for (const a of KEY_ATTRS) if (el.dataset[a]) return `[data-${a}="${CSS.escape(el.dataset[a])}"]`;
	return null;
}

let fallback = () => focusFirst(scope());
export const setFallback = (fn) => {
	fallback = fn;
};

/** Abre uma camada (overlay). O foco volta ao elemento anterior ao fechar. */
export function pushLayer(el, { onClose } = {}) {
	layers.push({ el, returnTo: cur, returnKey: keyOf(cur), onClose });
	focusFirst(el);
}

export function popLayer() {
	const layer = layers.pop();
	if (!layer) return null;
	layer.onClose?.();
	const sc = scope();
	let target = layer.returnTo;
	if (!target?.isConnected && layer.returnKey) target = sc.querySelector(`${layer.returnKey}[data-f]`);
	if (target && sc.contains(target) && visible(target)) focus(target, { scroll: false });
	else if (layers.length) focusFirst(sc);
	else fallback();
	return layer.el;
}

export const topLayer = () => layers.at(-1)?.el ?? null;
export const layerCount = () => layers.length;
