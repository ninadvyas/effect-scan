import {
	focusManager,
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";
import type { RequestEvent } from "./store";
import { trackQueryClient } from "./tanstack-query";

const realFetch = globalThis.fetch;
let untrack = () => {};
let root: Root | null = null;
beforeEach(() => {
	globalThis.fetch = vi.fn(async () => new Response("{}")) as never;
});
afterEach(() => {
	act(() => root?.unmount());
	root = null;
	untrack();
	stop();
	globalThis.fetch = realFetch;
});

const requests = () =>
	(globalThis.__EFFECT_SCAN__?.getReport().events ?? []).filter(
		(e): e is RequestEvent => e.type === "request",
	);
const tick = () =>
	act(async () => {
		await new Promise((r) => setTimeout(r, 5));
	});

const mount = async (client: QueryClient, interval?: number) => {
	function Todos() {
		const q = useQuery({
			queryKey: ["todos", 1],
			queryFn: () => fetch("/api/todos").then((r) => r.json()),
			refetchInterval: interval,
			retry: false,
		});
		return <p>{q.status}</p>;
	}
	root = createRoot(document.createElement("div"));
	await act(async () =>
		root?.render(
			<QueryClientProvider client={client}>
				<Todos />
			</QueryClientProvider>,
		),
	);
	await tick();
};

test("labels requests with the query key, the cause and the component", async () => {
	start();
	const client = new QueryClient();
	untrack = trackQueryClient(client);
	await mount(client);
	expect(requests()[0]).toMatchObject({
		url: "/api/todos",
		query: '["todos",1]',
		cause: "mount",
		component: "Todos",
		library: "@tanstack/query",
	});
	await act(() => client.invalidateQueries({ queryKey: ["todos"] }));
	expect(requests()[1]).toMatchObject({
		query: '["todos",1]',
		cause: "invalidate",
		component: "Todos",
		via: "query",
	});
	await act(async () => {
		focusManager.setFocused(false);
		focusManager.setFocused(true);
	});
	await tick();
	expect(requests()[2]).toMatchObject({ cause: "focus", component: "Todos" });
	await act(() =>
		client.prefetchQuery({
			queryKey: ["user"],
			queryFn: () => fetch("/api/user"),
		}),
	);
	expect(requests()[3]).toMatchObject({ query: '["user"]', cause: "prefetch" });
	focusManager.setFocused(undefined);
});

test("flags a refetch storm (N9) and the undo restores the client", async () => {
	start();
	const client = new QueryClient();
	untrack = trackQueryClient(client);
	await mount(client);
	for (let i = 0; i < 5; i++)
		await act(() => client.invalidateQueries({ queryKey: ["todos"] }));
	const storm = globalThis.__EFFECT_SCAN__
		?.getReport()
		.findings.find((f) => f.rule === "N9");
	expect(storm?.message).toMatch(
		/Query \["todos",1\] fetched \d× within \d+ms \(mount ×1, invalidate ×\d\)/,
	);
	untrack();
	untrack = () => {};
	await act(() => client.invalidateQueries({ queryKey: ["todos"] }));
	expect(requests().at(-1)?.query).toBeUndefined();
});

test("interval refetches are labelled", async () => {
	start();
	const client = new QueryClient();
	untrack = trackQueryClient(client);
	await mount(client, 10);
	await act(async () => {
		await new Promise((r) => setTimeout(r, 40));
	});
	expect(
		requests()
			.slice(1)
			.map((r) => r.cause),
	).toContain("interval");
});
