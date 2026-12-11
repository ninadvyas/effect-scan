import { act, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { routeOf } from "./network-rules";
import { start, stop } from "./start";

const realFetch = globalThis.fetch;
const realPO = globalThis.PerformanceObserver;
const clock = { t: 1000 };
// Each fetch waits until the test answers it.
let pending: ((status: number) => void)[] = [];

beforeEach(() => {
	clock.t = 1000;
	pending = [];
	vi.spyOn(performance, "now").mockImplementation(() => clock.t);
	globalThis.fetch = (() =>
		new Promise<Response>((resolve) =>
			pending.push((status) => resolve(new Response(null, { status }))),
		)) as typeof fetch;
});
afterEach(() => {
	stop();
	vi.restoreAllMocks();
	globalThis.fetch = realFetch;
	globalThis.PerformanceObserver = realPO;
});

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const findings = () => globalThis.__EFFECT_SCAN__?.getReport().findings ?? [];
const answer = async (status = 200) => {
	for (const p of pending.splice(0)) p(status);
	await new Promise((r) => setTimeout(r, 0));
};

test("routeOf normalises ids", () => {
	expect(routeOf("/api/users/42?x=1")).toBe("/api/users/:id");
	expect(routeOf("/api/o/3f2b8c1e-1d2a-4b3c-9d8e-0a1b2c3d4e5f/items/7")).toBe(
		"/api/o/:id/items/:id",
	);
	expect(routeOf("/api/search")).toBe("/api/search");
});

test("N1: same request twice within 1s", async () => {
	start();
	for (const wait of [0, 300]) {
		clock.t += wait;
		fetch("/api/me");
	}
	fetch("/api/me", { method: "POST", body: "a" });
	fetch("/api/me", { method: "POST", body: "b" });
	await answer();
	const n1 = findings().filter((f) => f.rule === "N1");
	expect(n1).toHaveLength(1);
	expect(n1[0]?.message).toMatch(
		/^`.*network-rules\.test\.tsx:\d+` fired GET \/api\/me 2× within 300ms\.$/,
	);
	clock.t += 2000;
	fetch("/api/me");
	expect(findings().filter((f) => f.rule === "N1")[0]?.count).toBe(1);
});

test("N3: five ids on one route in a burst", async () => {
	start();
	for (let id = 1; id <= 4; id++) fetch(`/api/users/${id}`);
	expect(findings()).toEqual([]);
	clock.t += 120;
	fetch("/api/users/5");
	expect(findings()[0]).toMatchObject({ rule: "N3" });
	expect(findings()[0]?.message).toContain(
		"fired 5 GET /api/users/:id requests within 120ms.",
	);
});

test("N6: failed and slow requests", async () => {
	start();
	fetch("/api/fail");
	await answer(500);
	fetch("/api/slow");
	clock.t += 1500;
	await answer();
	fetch("/api/ok");
	await answer();
	expect(findings().map((f) => f.message)).toEqual([
		expect.stringMatching(/^GET \/api\/fail from `.*` failed \(500\)\.$/),
		expect.stringMatching(/^GET \/api\/slow from `.*` took 1500ms\.$/),
	]);
});

test("N6 ignores aborted requests", async () => {
	globalThis.fetch = (() =>
		Promise.reject(new DOMException("x", "AbortError"))) as typeof fetch;
	start();
	await fetch("/api/gone").catch(() => {});
	expect(findings()).toEqual([]);
});

test("N7: heavy response", async () => {
	let push: (entries: unknown[]) => void = () => {};
	globalThis.PerformanceObserver = class {
		constructor(cb: (list: { getEntries: () => unknown[] }) => void) {
			push = (entries) => cb({ getEntries: () => entries });
		}
		observe() {}
		disconnect() {}
	} as unknown as typeof PerformanceObserver;
	start();
	fetch("/api/heavy");
	push([
		{
			name: new URL("/api/heavy", location.href).href,
			startTime: clock.t,
			transferSize: 614_400,
		},
	]);
	expect(findings()[0]).toMatchObject({ rule: "N7", severity: "info" });
	expect(findings()[0]?.message).toMatch(/transferred 600KB\.$/);
});

const mount = async (el: React.ReactNode) => {
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(el));
	return root;
};
const flush = (status = 200) => act(() => answer(status));

function Level({ depth }: { depth: number }) {
	const [ready, setReady] = useState(false);
	useEffect(() => {
		fetch(`/api/level/${depth}`).then(() => setReady(true));
	}, [depth]);
	return ready && depth < 3 ? <Level depth={depth + 1} /> : null;
}

test("N2: three requests in a row from the same component", async () => {
	start();
	await mount(<Level depth={1} />);
	for (let i = 0; i < 3; i++) {
		clock.t += 200;
		await flush();
	}
	const n2 = findings().filter((f) => f.rule === "N2");
	expect(n2).toHaveLength(1);
	expect(n2[0]?.message).toBe(
		"`Level` ran 3 requests one after another (GET /api/level/1 → GET /api/level/2 → GET /api/level/3) taking 600ms; in parallel about 200ms.",
	);
});

function Search({ q, abort }: { q: string; abort?: boolean }) {
	useEffect(() => {
		const ctrl = new AbortController();
		fetch(`/api/search?q=${q}`, { signal: ctrl.signal }).catch(() => {});
		return () => {
			if (abort) ctrl.abort();
		};
	}, [q, abort]);
	return null;
}

test("N5: effect re-runs while its request is in flight", async () => {
	start();
	const root = await mount(<Search q="a" />);
	await act(async () => root.render(<Search q="ab" />));
	const n5 = findings().filter((f) => f.rule === "N5");
	expect(n5).toHaveLength(1);
	expect(n5[0]?.message).toMatch(
		/^`useEffect #1 in Search` re-ran while its GET \/api\/search\?q=a was still in flight/,
	);
});

test("N5 stays quiet when the cleanup aborts", async () => {
	start();
	const root = await mount(<Search q="a" abort />);
	await act(async () => root.render(<Search q="ab" abort />));
	expect(findings().filter((f) => f.rule === "N5")).toEqual([]);
});

function Late() {
	const [v, setV] = useState("");
	useEffect(() => {
		fetch("/api/late").then(() => setV("done"));
	}, []);
	return <p>{v}</p>;
}

test("N8: response settles after the component unmounted", async () => {
	start();
	const root = await mount(
		<div>
			<Late />
		</div>,
	);
	await act(async () => root.render(<div />));
	clock.t += 250;
	await flush();
	const n8 = findings().filter((f) => f.rule === "N8");
	expect(n8[0]?.message).toBe(
		"GET /api/late from `useEffect #1 in Late` settled 250ms after `Late` unmounted.",
	);
});

let rerender = () => {};
function Noisy() {
	const [n, setN] = useState(0);
	rerender = () => setN((x) => x + 1);
	useEffect(() => {
		fetch(`/api/noisy?n=${n}`);
	});
	return null;
}

test("N4: requests from an effect already flagged E1", async () => {
	start();
	await mount(<Noisy />);
	for (let i = 0; i < 3; i++) await act(async () => rerender());
	expect(findings().map((f) => f.rule)).toContain("E1");
	expect(findings().find((f) => f.rule === "N4")).toMatchObject({
		id: "N4:Noisy#0",
		effect: 0,
	});
});

test("E6 only when StrictMode's double mount repeats a request it didn't abort; no N1 for that pair", async () => {
	start();
	function Leaky() {
		useEffect(() => {
			fetch("/api/strict");
		}, []);
		return null;
	}
	function Aborts() {
		useEffect(() => {
			const ctrl = new AbortController();
			fetch("/api/aborts", { signal: ctrl.signal }).catch(() => {});
			return () => ctrl.abort();
		}, []);
		return null;
	}
	function Quiet() {
		useEffect(() => {}, []);
		return null;
	}
	await act(async () =>
		createRoot(document.createElement("div")).render(
			<StrictMode>
				<Leaky />
				<Aborts />
				<Quiet />
			</StrictMode>,
		),
	);
	await answer();
	expect(findings().map((f) => [f.rule, f.component, f.message])).toEqual([
		[
			"E6",
			"Leaky",
			"StrictMode ran `useEffect #1 in Leaky` twice on mount and it sent GET /api/strict both times without aborting the first.",
		],
	]);
});
