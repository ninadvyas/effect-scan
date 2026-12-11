import {
	createEngine,
	type Engine,
	type EngineOptions,
	type Report,
	toMarkdown,
} from "./store";

export type StartOptions = EngineOptions;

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

/** Start scanning (idempotent). Exposes `window.__EFFECT_SCAN__` for agents and the CLI. */
export const start = (options: StartOptions = {}): Engine => {
	if (engine) return engine;
	const e = createEngine(options);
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
	globalThis.__EFFECT_SCAN__ = undefined;
};
