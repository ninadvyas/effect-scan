import { afterEach, expect, test, vi } from "vitest";
import { isReadingSources } from "./dep-names";
import { start, stop } from "./start";

vi.mock("./dep-names", async (orig) => ({
	...(await orig<typeof import("./dep-names")>()),
	isReadingSources: vi.fn(() => false),
}));

const realFetch = globalThis.fetch;
afterEach(() => {
	stop();
	globalThis.fetch = realFetch;
});

test("ignores effect-scan's own source and source-map fetches", async () => {
	globalThis.fetch = vi.fn(
		async () => new Response("{}"),
	) as unknown as typeof fetch;
	start();
	vi.mocked(isReadingSources).mockReturnValue(true);
	await fetch("/src/search.tsx?t=1");
	await fetch("/assets/index-abc.js.map");
	await fetch("/api/search?q=a");
	vi.mocked(isReadingSources).mockReturnValue(false);
	await fetch("/assets/chunk.js");
	const urls = (globalThis.__EFFECT_SCAN__?.getReport().events ?? [])
		.filter((e) => e.type === "request")
		.map((e) => (e.type === "request" ? e.url : ""));
	expect(urls).toEqual(["/api/search?q=a", "/assets/chunk.js"]);
});
