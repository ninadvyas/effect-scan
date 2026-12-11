import { createOverlay, type Overlay } from "./overlay";
import {
	createEngine,
	createStore,
	type Engine,
	type EngineOptions,
	type Report,
	toMarkdown,
} from "./store";
import { createToolbar, type Toolbar } from "./toolbar";

export interface StartOptions extends EngineOptions {
	/** Show the in-page overlay and toolbar. Default false. */
	ui?: boolean;
}

export interface EffectScanApi {
	getReport: () => Report;
	getMarkdown: () => string;
	clear: () => void;
	stop: () => void;
}

declare global {
	var __EFFECT_SCAN__: EffectScanApi | undefined;
}

let engine: Engine | null = null;
let overlay: Overlay | null = null;
let toolbar: Toolbar | null = null;

/** Start scanning (idempotent). Exposes `window.__EFFECT_SCAN__` for agents and the CLI. */
export const start = (options: StartOptions = {}): Engine => {
	if (engine) return engine;
	const { ui, ...rest } = options;
	const store = rest.store ?? createStore(rest.bufferSize);
	if (ui && typeof document !== "undefined") {
		try {
			overlay = createOverlay(store);
			toolbar = createToolbar(store);
		} catch {}
	}
	const e = createEngine({
		...rest,
		store,
		onEffect: (event, fiber) => {
			rest.onEffect?.(event, fiber);
			overlay?.pulse(event, fiber);
		},
	});
	engine = e;
	globalThis.__EFFECT_SCAN__ = {
		getReport: () => e.store.getReport(),
		getMarkdown: () => toMarkdown(e.store.getReport()),
		clear: () => e.store.clear(),
		stop,
	};
	return e;
};

export const stop = () => {
	engine?.stop();
	engine = null;
	overlay?.destroy();
	overlay = null;
	toolbar?.destroy();
	toolbar = null;
	globalThis.__EFFECT_SCAN__ = undefined;
};
