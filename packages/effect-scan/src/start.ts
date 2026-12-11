import { getRDTHook, instrument } from "bippy";
import { fail, onInternalError } from "./guard";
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
import { registerWebMcpTools } from "./webmcp";

export interface StartOptions extends EngineOptions {
	/** Show the in-page overlay and toolbar. Default false. */
	ui?: boolean;
	/** Also run on a production React build. Default false: effect-scan turns itself off there. */
	production?: boolean;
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
let unwatch: (() => void) | null = null;
let unregisterTools: (() => void) | null = null;

// React's bundleType: 0 = production build, 1 = development.
const builds = () =>
	[...(getRDTHook().renderers?.values() ?? [])].map(
		(r) => (r as { bundleType?: number }).bundleType,
	);
// Next.js dev mounts its error overlay with a production react-dom next to the app's dev one.
const productionOnly = () => {
	const b = builds();
	return b.includes(0) && !b.includes(1);
};

/**
 * Start scanning (idempotent). Exposes `window.__EFFECT_SCAN__` for agents and the CLI.
 * Returns null (and does nothing) on a production React build, or if it fails to start.
 */
export function start(options: StartOptions & { production: true }): Engine;
export function start(options?: StartOptions): Engine | null;
export function start(options: StartOptions = {}): Engine | null {
	if (engine) return engine;
	// Another copy (e.g. injected by `effect-scan report`) is already running.
	if (globalThis.__EFFECT_SCAN__) return null;
	try {
		return run(options);
	} catch (e) {
		fail(e);
		return null;
	}
}

const run = ({ ui, production, ...rest }: StartOptions): Engine | null => {
	if (!production) {
		if (productionOnly()) return null;
		// React usually loads after us: turn off on the first commit if it is a production build.
		unwatch = instrument({
			onCommitFiberRoot() {
				if (productionOnly()) stop();
			},
		});
	}
	onInternalError(stop);
	const store = rest.store ?? createStore(rest.bufferSize);
	if (ui && typeof document !== "undefined") {
		const mountUi = () => {
			overlay = createOverlay(store);
			toolbar = createToolbar(store);
		};
		// Injected before the page exists (Playwright init scripts): add the UI once it does.
		if (!document.documentElement)
			document.addEventListener(
				"DOMContentLoaded",
				() => {
					try {
						if (engine) mountUi();
					} catch (e) {
						fail(e);
					}
				},
				{ once: true },
			);
		else
			try {
				mountUi();
			} catch (e) {
				fail(e);
				return null;
			}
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
	const api: EffectScanApi = {
		getReport: () => e.store.getReport(),
		getMarkdown: () => toMarkdown(e.store.getReport()),
		clear: () => e.store.clear(),
		stop,
	};
	globalThis.__EFFECT_SCAN__ = api;
	unregisterTools = registerWebMcpTools(api);
	return e;
};

export const stop = () => {
	unwatch?.();
	unwatch = null;
	unregisterTools?.();
	unregisterTools = null;
	engine?.stop();
	engine = null;
	overlay?.destroy();
	overlay = null;
	toolbar?.destroy();
	toolbar = null;
	globalThis.__EFFECT_SCAN__ = undefined;
};
