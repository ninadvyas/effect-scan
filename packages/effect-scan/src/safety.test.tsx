import { getRDTHook } from "bippy";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	stop();
	warn.mockRestore();
});
const notices = () =>
	warn.mock.calls.filter((c: unknown[]) =>
		String(c[0]).includes("internal error"),
	);

let bump = () => {};
let runs = 0;
function App() {
	const [n, setN] = useState(0);
	bump = () => setN(n + 1);
	useEffect(() => {
		runs++;
	});
	return <p>{n}</p>;
}
const mount = async () => {
	const el = document.createElement("div");
	const root = createRoot(el);
	await act(async () => root.render(<App />));
	return el;
};

test("an error inside effect-scan never reaches the app, and stops it with one notice", async () => {
	const engine = start();
	if (!engine) throw new Error("not started");
	vi.spyOn(engine.store, "push").mockImplementation(() => {
		throw new Error("boom");
	});
	runs = 0;
	const el = await mount();
	await act(async () => bump());
	await act(async () => bump());
	expect(el.textContent).toBe("2");
	expect(runs).toBe(3);
	expect(notices()).toHaveLength(1);
	expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
});

test("a throwing store listener stops effect-scan without touching the app", async () => {
	const engine = start();
	engine?.store.subscribe(() => {
		throw new Error("listener");
	});
	const el = await mount();
	await act(async () => bump());
	expect(el.textContent).toBe("1");
	expect(notices()).toHaveLength(1);
	expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
});

test("a later start() works again and re-arms the notice", async () => {
	const engine = start();
	expect(engine).not.toBeNull();
	await mount();
	expect(globalThis.__EFFECT_SCAN__?.getReport().summary.effects).toBe(1);
});

const frame = () =>
	act(async () => {
		await new Promise((r) => requestAnimationFrame(() => r(null)));
	});
const ui = () => document.querySelectorAll("[data-effect-scan]").length;

test("an overlay error stops effect-scan and removes its UI, the app keeps running", async () => {
	const getContext = vi
		.spyOn(HTMLCanvasElement.prototype, "getContext")
		.mockReturnValue({
			setTransform() {
				throw new Error("canvas");
			},
		} as never);
	try {
		expect(start({ ui: true })).not.toBeNull();
		expect(ui()).toBe(2);
		const el = await mount();
		await frame();
		await act(async () => bump());
		expect(el.textContent).toBe("1");
		expect(notices()).toHaveLength(1);
		expect(ui()).toBe(0);
		expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
	} finally {
		getContext.mockRestore();
	}
});

test("a toolbar error stops effect-scan with one notice", async () => {
	const engine = start({ ui: true });
	vi.spyOn(
		engine?.store as NonNullable<typeof engine>["store"],
		"getSlots",
	).mockImplementation(() => {
		throw new Error("toolbar");
	});
	await mount();
	// Alt+Shift+E opens the panel, which renders the Effects tab.
	dispatchEvent(
		new KeyboardEvent("keydown", {
			altKey: true,
			shiftKey: true,
			code: "KeyE",
		}),
	);
	await frame();
	expect(notices()).toHaveLength(1);
	expect(ui()).toBe(0);
	expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
	localStorage.clear();
});

test("if the UI can't be created, effect-scan doesn't start half-way", () => {
	const attach = vi
		.spyOn(HTMLElement.prototype, "attachShadow")
		.mockImplementation(() => {
			throw new Error("no shadow DOM");
		});
	try {
		const fetchBefore = globalThis.fetch;
		expect(start({ ui: true })).toBeNull();
		expect(notices()).toHaveLength(1);
		expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
		expect(globalThis.fetch).toBe(fetchBefore);
	} finally {
		attach.mockRestore();
	}
});

test("injected before the page exists, it starts and adds the UI on DOMContentLoaded", () => {
	const html = document.documentElement;
	document.removeChild(html);
	try {
		expect(start({ ui: true })).not.toBeNull();
	} finally {
		document.appendChild(html);
	}
	expect(ui()).toBe(0);
	document.dispatchEvent(new Event("DOMContentLoaded"));
	expect(ui()).toBe(2);
	expect(notices()).toHaveLength(0);
});

test("an error in the network patch never breaks the app's request, and restores the patched globals", async () => {
	const realFetch = globalThis.fetch;
	const stub = vi.fn(async () => new Response("ok"));
	globalThis.fetch = stub as unknown as typeof fetch;
	const listen = EventTarget.prototype.addEventListener;
	const interval = globalThis.setInterval;
	const send = XMLHttpRequest.prototype.send;
	try {
		expect(start()).not.toBeNull();
		expect(globalThis.fetch).not.toBe(stub);
		// A URL object whose toString throws: reading it is effect-scan's job, not the app's.
		const bad = {
			toString() {
				throw new Error("url");
			},
		};
		const res = await fetch(bad as unknown as string);
		expect(await res.text()).toBe("ok");
		expect(stub).toHaveBeenCalledWith(bad);
		expect(notices()).toHaveLength(1);
		expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
		expect(globalThis.fetch).toBe(stub);
		expect(EventTarget.prototype.addEventListener).toBe(listen);
		expect(globalThis.setInterval).toBe(interval);
		expect(XMLHttpRequest.prototype.send).toBe(send);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("failing to read dependency names falls back to positions, silently", async () => {
	const { getDepNames } = await import("./dep-names");
	const { getFiber, isCompositeFiber, traverseFiber } = await import("bippy");
	const el = await mount();
	const fiber = traverseFiber(
		getFiber(el.firstChild as Element),
		(f) => isCompositeFiber(f),
		true,
	);
	await expect(
		getDepNames(fiber as never, async () => {
			throw new Error("source");
		}),
	).resolves.toEqual([null]);
	expect(notices()).toHaveLength(0);
});

// These register fake renderers, so they run last. jsdom's React counts as a dev renderer.
const hook = () => getRDTHook();
const devIds = () =>
	[...(hook().renderers?.entries() ?? [])]
		.filter(([, r]) => (r as { bundleType?: number }).bundleType === 1)
		.map(([id]) => id);
const prodRenderer = {
	bundleType: 0,
	version: "19.0.0",
	rendererPackageName: "react-dom",
};
// A real FiberRoot to "commit" from the fake renderer.
const realRoot = async () => {
	const el = await mount();
	const key = Object.keys(el).find((k) => k.startsWith("__reactContainer$"));
	return (el as unknown as Record<string, { stateNode: unknown }>)[key ?? ""]
		?.stateNode;
};

test("ignores a production renderer next to a development one (Next.js dev overlay)", async () => {
	expect(start()).not.toBeNull();
	const id = hook().inject(prodRenderer as never);
	try {
		hook().onCommitFiberRoot?.(id, (await realRoot()) as never);
		expect(globalThis.__EFFECT_SCAN__).toBeDefined();
		expect(notices()).toHaveLength(0);
	} finally {
		hook().renderers?.delete(id);
	}
});

test("turns itself off when a production React build commits", async () => {
	const root = await realRoot();
	const dev = new Map(devIds().map((id) => [id, hook().renderers?.get(id)]));
	for (const id of dev.keys()) hook().renderers?.delete(id);
	try {
		const fetchBefore = globalThis.fetch;
		expect(start()).not.toBeNull();
		expect(globalThis.fetch).not.toBe(fetchBefore);
		const id = hook().inject(prodRenderer as never);
		hook().onCommitFiberRoot?.(id, root as never);
		expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
		expect(globalThis.fetch).toBe(fetchBefore);
		expect(notices()).toHaveLength(0);

		const listen = EventTarget.prototype.addEventListener;
		expect(start()).toBeNull();
		expect(globalThis.__EFFECT_SCAN__).toBeUndefined();
		expect(globalThis.fetch).toBe(fetchBefore);
		expect(EventTarget.prototype.addEventListener).toBe(listen);

		expect(start({ production: true })).not.toBeNull();
		expect(globalThis.__EFFECT_SCAN__).toBeDefined();
	} finally {
		for (const [id, r] of dev) hook().renderers?.set(id, r as never);
	}
});
