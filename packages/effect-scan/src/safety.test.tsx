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
