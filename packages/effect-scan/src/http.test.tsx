import axios from "axios";
import ky from "ky";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { trackAxios, trackKy } from "./http";
import { start, stop } from "./start";
import type { RequestEvent } from "./store";

const realFetch = globalThis.fetch;
beforeEach(() => {
	globalThis.fetch = vi.fn(async () => new Response("{}")) as never;
});
afterEach(() => {
	stop();
	globalThis.fetch = realFetch;
});

const requests = () =>
	(globalThis.__EFFECT_SCAN__?.getReport().events ?? []).filter(
		(e): e is RequestEvent => e.type === "request",
	);
const settle = () =>
	act(async () => {
		await new Promise((r) => setTimeout(r, 20));
	});

/** Renders a component whose effect calls `run` once. */
const inEffect = async (run: () => unknown) => {
	function Loader() {
		useEffect(() => {
			Promise.resolve(run()).catch(() => {});
		}, []);
		return null;
	}
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(<Loader />));
	await settle();
	act(() => root.unmount());
};

const withAsyncInterceptor = () => {
	const instance = axios.create({ baseURL: "/api", adapter: "xhr" });
	instance.interceptors.request.use(async (config) => {
		await new Promise((r) => setTimeout(r, 1));
		return config;
	});
	return instance;
};

test("axios after an async interceptor loses its owner without tracking", async () => {
	start();
	const api = withAsyncInterceptor();
	await inEffect(() => api.get("/users", { params: { page: 2 } }));
	expect(requests()[0]).toMatchObject({
		url: "/api/users?page=2",
		via: null,
		library: "axios",
	});
});

test("trackAxios keeps the effect owner across async interceptors", async () => {
	start();
	const api = trackAxios(withAsyncInterceptor());
	await inEffect(() => api.get("/users", { params: { page: 2 } }));
	await inEffect(() => api.post("teams", { name: "x" }));
	await inEffect(() => api({ url: "/me", method: "put" }));
	expect(
		requests().map((r) => [r.method, r.url, r.via, r.component, r.library]),
	).toEqual([
		["GET", "/api/users?page=2", "effect", "Loader", "axios"],
		["POST", "/api/teams", "effect", "Loader", "axios"],
		["PUT", "/api/me", "effect", "Loader", "axios"],
	]);
	expect(requests()[0]?.initiator).toContain("http.test.tsx");
	expect(api.defaults.baseURL).toBe("/api");
});

test("trackKy keeps the effect owner across ky's microtask", async () => {
	start();
	await inEffect(() => ky.get(`${location.origin}/api/plain`));
	const api = trackKy(ky);
	await inEffect(() => api.get(`${location.origin}/api/items`));
	await inEffect(() =>
		api(`${location.origin}/api/direct`, { method: "delete" }),
	);
	expect(requests().map((r) => [r.method, r.url, r.via, r.library])).toEqual([
		["GET", "/api/plain", null, "ky"],
		["GET", "/api/items", "effect", "ky"],
		["DELETE", "/api/direct", "effect", "ky"],
	]);
});

test("tracking is a no-op when effect-scan is not running", async () => {
	const api = trackKy(ky);
	await expect(api.get(`${location.origin}/api/x`).json()).resolves.toEqual({});
});
