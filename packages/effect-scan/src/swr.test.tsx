import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import useSWR, { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";
import type { RequestEvent } from "./store";
import { effectScanSWR } from "./swr";

const realFetch = globalThis.fetch;
let root: Root | null = null;
beforeEach(() => {
	globalThis.fetch = vi.fn(async () => new Response("{}")) as never;
});
afterEach(() => {
	act(() => root?.unmount());
	root = null;
	stop();
	globalThis.fetch = realFetch;
});

const requests = () =>
	(globalThis.__EFFECT_SCAN__?.getReport().events ?? []).filter(
		(e): e is RequestEvent => e.type === "request",
	);
const wait = (ms: number) =>
	act(async () => {
		await new Promise((r) => setTimeout(r, ms));
	});

test("labels SWR requests with the key, the cause and the component", async () => {
	start();
	function Profile() {
		const { data } = useSWR(["/api/user", 7], ([url]) =>
			fetch(url).then((r) => r.json()),
		);
		return <p>{data ? "ok" : "…"}</p>;
	}
	root = createRoot(document.createElement("div"));
	await act(async () =>
		root?.render(
			<SWRConfig
				value={{
					use: [effectScanSWR],
					provider: () => new Map(),
					dedupingInterval: 0,
					focusThrottleInterval: 0,
				}}
			>
				<Profile />
			</SWRConfig>,
		),
	);
	await wait(5);
	expect(requests()[0]).toMatchObject({
		url: "/api/user",
		query: '["/api/user",7]',
		cause: "mount",
		component: "Profile",
		library: "swr",
	});
	await act(async () => {
		window.dispatchEvent(new Event("focus"));
	});
	await wait(5);
	expect(requests()[1]).toMatchObject({
		query: '["/api/user",7]',
		cause: "focus",
		component: "Profile",
	});
});

test("labels interval revalidation", async () => {
	await wait(120); // let the focus from the previous test age out
	start();
	function Clock() {
		useSWR("/api/time", (url: string) => fetch(url), { refreshInterval: 10 });
		return null;
	}
	root = createRoot(document.createElement("div"));
	await act(async () =>
		root?.render(
			<SWRConfig
				value={{
					use: [effectScanSWR],
					provider: () => new Map(),
					dedupingInterval: 0,
				}}
			>
				<Clock />
			</SWRConfig>,
		),
	);
	await wait(50);
	const causes = requests().map((r) => r.cause);
	expect(causes[0]).toBe("mount");
	expect(causes.slice(1)).toContain("interval");
	expect(requests()[0]?.query).toBe("/api/time");
});
