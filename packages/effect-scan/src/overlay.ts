import type { Fiber } from "bippy";
import { fail } from "./guard";
import type { EffectEvent, Finding, Severity, Store } from "./store";

export const COLORS: Record<Severity | "ok", string> = {
	error: "#FF4D4D",
	warning: "#FFB020",
	info: "#6CB6FF",
	ok: "#B4F34A",
};
const RANK: Record<Severity, number> = { error: 3, warning: 2, info: 1 };
const FADE_MS = 600;
const MAX_PULSES = 200;
const MAX_NODES = 20;

/** Colour of the worst finding for these effect slots, else the accent. */
export const colorFor = (
	findings: Finding[],
	component: string,
	indices: number[],
) => {
	let worst: Severity | null = null;
	for (const f of findings) {
		if (f.component !== component || f.effect === undefined) continue;
		if (!indices.includes(f.effect)) continue;
		if (!worst || RANK[f.severity] > RANK[worst]) worst = f.severity;
	}
	return COLORS[worst ?? "ok"];
};

/** `Component · effect #1 #2 · changed deps` */
export const labelFor = (events: EffectEvent[]) => {
	const first = events[0] as EffectEvent;
	const slots = [...new Set(events.map((e) => `#${e.index + 1}`))].join(" ");
	const changed = [...new Set(events.flatMap((e) => e.changed))];
	const why = changed.length
		? changed.join(", ")
		: first.reason === "mount"
			? "mount"
			: first.reason === "no-deps"
				? "no deps"
				: "";
	return [first.component, `effect ${slots}`, why].filter(Boolean).join(" · ");
};

/** DOM elements a component renders (its nearest host fibers). */
export const hostElements = (fiber: Fiber, max = MAX_NODES) => {
	const out: Element[] = [];
	const stack: (Fiber | null)[] = [fiber.child];
	while (stack.length && out.length < max) {
		const f = stack.pop();
		if (!f) continue;
		stack.push(f.sibling);
		if (f.stateNode instanceof Element) out.push(f.stateNode);
		else stack.push(f.child);
	}
	return out;
};

interface Pulse {
	rects: DOMRect[];
	label: string;
	color: string;
	start: number;
}

/**
 * Full-viewport canvas that pulses a component's DOM nodes each time one of its
 * effects runs. Work is batched per animation frame. An error stops effect-scan (guard.ts).
 */
export const createOverlay = (store: Store) => {
	const host = document.createElement("div");
	host.setAttribute("data-effect-scan", "overlay");
	const shadow = host.attachShadow({ mode: "open" });
	const canvas = document.createElement("canvas");
	canvas.style.cssText =
		"position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646";
	shadow.append(canvas);
	document.documentElement.append(host);

	let ctx: CanvasRenderingContext2D | null = null;
	try {
		ctx = canvas.getContext("2d");
	} catch {}
	const queued = new Map<number, { fiber: Fiber; events: EffectEvent[] }>();
	let pulses: Pulse[] = [];
	let raf = 0;
	let dead = false;

	const schedule = () => {
		if (!raf && !dead) raf = requestAnimationFrame(frame);
	};

	const collect = (t: number) => {
		const findings = store.getFindings();
		for (const { fiber, events } of queued.values()) {
			if (pulses.length >= MAX_PULSES) break;
			const rects = hostElements(fiber)
				.map((el) => el.getBoundingClientRect())
				.filter((r) => r.width > 0 && r.height > 0);
			if (!rects.length) continue;
			const first = events[0] as EffectEvent;
			pulses.push({
				rects,
				label: labelFor(events),
				color: colorFor(
					findings,
					first.component,
					events.map((e) => e.index),
				),
				start: t,
			});
		}
		queued.clear();
	};

	const draw = (c: CanvasRenderingContext2D, t: number) => {
		const dpr = window.devicePixelRatio || 1;
		const w = Math.floor(innerWidth * dpr);
		const h = Math.floor(innerHeight * dpr);
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		c.setTransform(dpr, 0, 0, dpr, 0, 0);
		c.clearRect(0, 0, innerWidth, innerHeight);
		c.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
		c.lineWidth = 2;
		for (const p of pulses) {
			c.globalAlpha = Math.max(0, 1 - (t - p.start) / FADE_MS);
			c.strokeStyle = p.color;
			for (const r of p.rects) c.strokeRect(r.x, r.y, r.width, r.height);
			const r = p.rects[0] as DOMRect;
			const tw = c.measureText(p.label).width + 8;
			const y = r.y >= 16 ? r.y - 16 : r.y;
			c.fillStyle = p.color;
			c.fillRect(r.x, y, tw, 16);
			c.fillStyle = "#0A0A0A";
			c.fillText(p.label, r.x + 4, y + 12);
		}
		c.globalAlpha = 1;
	};

	function frame(t: number) {
		raf = 0;
		try {
			collect(t);
			pulses = pulses.filter((p) => t - p.start < FADE_MS);
			if (ctx) draw(ctx, t);
			else pulses = [];
			if (pulses.length) schedule();
		} catch (e) {
			destroy();
			fail(e);
		}
	}

	const destroy = () => {
		dead = true;
		if (raf) cancelAnimationFrame(raf);
		raf = 0;
		queued.clear();
		pulses = [];
		host.remove();
	};

	return {
		pulse(event: EffectEvent, fiber: Fiber) {
			if (dead || store.isPaused()) return;
			const q = queued.get(event.fiberId);
			if (q) q.events.push(event);
			else queued.set(event.fiberId, { fiber, events: [event] });
			schedule();
		},
		destroy,
		/** Pulses being drawn right now. */
		get active() {
			return pulses.length;
		},
	};
};
export type Overlay = ReturnType<typeof createOverlay>;
