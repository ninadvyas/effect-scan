import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";
import type { RequestEvent } from "./store";

const realFetch = globalThis.fetch;
const realXhr = globalThis.XMLHttpRequest;
const realPO = globalThis.PerformanceObserver;
let stub: ReturnType<typeof vi.fn>;

beforeEach(() => {
	stub = vi.fn(async () => new Response("{}", { status: 200 }));
	globalThis.fetch = stub as unknown as typeof fetch;
});
afterEach(() => {
	stop();
	globalThis.fetch = realFetch;
	globalThis.XMLHttpRequest = realXhr;
	globalThis.PerformanceObserver = realPO;
});

const requests = () =>
	(globalThis.__EFFECT_SCAN__?.getReport().events ?? []).filter(
		(e): e is RequestEvent => e.type === "request",
	);

test("records a fetch and updates it when it finishes", async () => {
	start();
	const res = await fetch("/api/items?page=2", {
		method: "post",
		body: "secret body",
	});
	expect(res.status).toBe(200);
	const [req] = requests();
	expect(req).toMatchObject({
		method: "POST",
		url: "/api/items?page=2",
		status: 200,
	});
	expect(req?.duration).toBeGreaterThanOrEqual(0);
	expect(stub).toHaveBeenCalledWith("/api/items?page=2", {
		method: "post",
		body: "secret body",
	});
	expect(JSON.stringify(globalThis.__EFFECT_SCAN__?.getReport())).not.toContain(
		"secret body",
	);
});

test("reads method and url from a Request and redacts secret query values", async () => {
	start();
	await fetch(
		new Request("https://api.example.com/x?token=abc&q=1", { method: "PUT" }),
	);
	expect(requests()[0]).toMatchObject({
		method: "PUT",
		url: "https://api.example.com/x?token=redacted&q=1",
	});
});

test("passes rejections through and records the error", async () => {
	stub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
	start();
	await expect(fetch("/api/down")).rejects.toThrow("Failed to fetch");
	expect(requests()[0]).toMatchObject({
		status: null,
		error: "Failed to fetch",
	});
});

test("marks aborted requests", async () => {
	stub.mockImplementationOnce(
		(_url: unknown, init?: RequestInit) =>
			new Promise((_, reject) =>
				init?.signal?.addEventListener("abort", () =>
					reject(new DOMException("aborted", "AbortError")),
				),
			),
	);
	start();
	const ctrl = new AbortController();
	const p = fetch("/api/slow", { signal: ctrl.signal });
	ctrl.abort();
	await expect(p).rejects.toThrow();
	expect(requests()[0]?.error).toBe("aborted");
});

class FakeXhr extends EventTarget {
	status = 0;
	open(_method: string, _url: string) {}
	send(_body?: unknown) {
		setTimeout(() => {
			this.status = 404;
			this.dispatchEvent(new Event("loadend"));
		});
	}
}

test("records XHR requests", async () => {
	globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
	start();
	const xhr = new XMLHttpRequest();
	xhr.open("get", "/api/missing");
	xhr.send();
	expect(requests()[0]).toMatchObject({ method: "GET", status: null });
	await new Promise((r) => xhr.addEventListener("loadend", r));
	expect(requests()[0]).toMatchObject({ url: "/api/missing", status: 404 });
});

test("joins resource timing for the response size", async () => {
	let push: (entries: unknown[]) => void = () => {};
	globalThis.PerformanceObserver = class {
		constructor(cb: (list: { getEntries: () => unknown[] }) => void) {
			push = (entries) => cb({ getEntries: () => entries });
		}
		observe() {}
		disconnect() {}
	} as unknown as typeof PerformanceObserver;
	start();
	await fetch("/api/heavy");
	push([
		{
			name: new URL("/api/heavy", location.href).href,
			startTime: performance.now(),
			transferSize: 0,
			encodedBodySize: 600_000,
		},
	]);
	expect(requests()[0]?.size).toBe(600_000);
});

test("restores fetch on stop and can be turned off", async () => {
	start();
	expect(globalThis.fetch).not.toBe(stub);
	stop();
	expect(globalThis.fetch).toBe(stub);
	start({ network: false });
	expect(globalThis.fetch).toBe(stub);
	await fetch("/api/x");
	expect(requests()).toEqual([]);
});
