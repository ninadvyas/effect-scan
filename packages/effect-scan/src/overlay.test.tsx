import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import {
	COLORS,
	colorFor,
	createOverlay,
	hostElements,
	labelFor,
	type Overlay,
} from "./overlay";
import { start, stop } from "./start";
import {
	createEngine,
	createStore,
	type EffectEvent,
	type Engine,
	type Finding,
} from "./store";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let engine: Engine | null = null;
let overlay: Overlay | null = null;
const startOverlay = () => {
	const store = createStore();
	const o = createOverlay(store);
	overlay = o;
	engine = createEngine({ store, onEffect: (e, f) => o.pulse(e, f) });
};

afterEach(() => {
	engine?.stop();
	overlay?.destroy();
	stop();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const event = (over: Partial<EffectEvent> = {}): EffectEvent => ({
	type: "effect",
	at: 0,
	component: "List",
	fiberId: 1,
	index: 0,
	kind: "passive",
	reason: "deps-changed",
	changed: [],
	duration: 1,
	setState: false,
	...over,
});
const finding = (severity: Finding["severity"], effect: number) =>
	({ component: "List", effect, severity }) as Finding;

test("colour is the worst finding for the effect slot, else the accent", () => {
	const list = [finding("info", 0), finding("error", 1), finding("warning", 0)];
	expect(colorFor(list, "List", [0])).toBe(COLORS.warning);
	expect(colorFor(list, "List", [0, 1])).toBe(COLORS.error);
	expect(colorFor(list, "List", [2])).toBe(COLORS.ok);
	expect(colorFor(list, "Other", [0])).toBe(COLORS.ok);
});

test("label names the component, effect slots and why it ran", () => {
	expect(labelFor([event({ changed: ["userId"] })])).toBe(
		"List · effect #1 · userId",
	);
	expect(
		labelFor([
			event({ reason: "mount" }),
			event({ index: 1, reason: "mount" }),
		]),
	).toBe("List · effect #1 #2 · mount");
});

let bump = () => {};
function Box() {
	const [n, setN] = useState(0);
	bump = () => setN((x) => x + 1);
	useEffect(() => {}, [n]);
	return (
		<>
			<span>a</span>
			<b>
				<i>nested</i>
			</b>
		</>
	);
}

test("pulses are batched per frame and drawn on the component's DOM nodes", async () => {
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
		frames.push(cb);
		return frames.length;
	});
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
		new DOMRect(10, 20, 30, 40),
	);
	const strokeRect = vi.fn();
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		setTransform() {},
		clearRect() {},
		strokeRect,
		fillRect() {},
		fillText() {},
		measureText: () => ({ width: 50 }),
	} as unknown as CanvasRenderingContext2D);

	startOverlay();
	expect(document.querySelector("[data-effect-scan=overlay]")).not.toBeNull();
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(<Box />));
	await act(async () => bump());
	await act(async () => bump());
	expect(frames).toHaveLength(1);
	(frames.shift() as FrameRequestCallback)(1000);
	// Three runs of one component → one pulse → one outline per root DOM node (span, b).
	expect(strokeRect).toHaveBeenCalledTimes(2);
	expect(frames).toHaveLength(1);
	(frames.shift() as FrameRequestCallback)(1700);
	expect(frames).toHaveLength(0);
	overlay?.destroy();
	expect(document.querySelector("[data-effect-scan=overlay]")).toBeNull();
});

test("hostElements stops at the first DOM node of each branch", () => {
	const span = document.createElement("span");
	const fiber = {
		child: {
			stateNode: null,
			child: { stateNode: span, child: null, sibling: null },
			sibling: null,
		},
	} as never;
	expect(hostElements(fiber)).toEqual([span]);
});

test("without a canvas context the overlay stays idle", async () => {
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
	start({ ui: true });
	expect(document.querySelector("[data-effect-scan=toolbar]")).not.toBeNull();
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(<Box />));
	await new Promise((r) => requestAnimationFrame(r));
	expect(document.querySelector("[data-effect-scan=overlay]")).not.toBeNull();
});
