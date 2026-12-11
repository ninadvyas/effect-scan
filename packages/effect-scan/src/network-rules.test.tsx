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
