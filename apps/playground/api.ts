import type { Plugin } from "vite";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Fake API for the bug zoo. Every route answers with JSON after a delay.
export const fakeApi = (): Plugin => ({
	name: "fake-api",
	configureServer(server) {
		server.middlewares.use(async (req, res, next) => {
			const url = new URL(req.url ?? "/", "http://x");
			if (!url.pathname.startsWith("/api/")) return next();
			const path = url.pathname.slice(5);
			const send = (status: number, body: unknown) => {
				res.statusCode = status;
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify(body));
			};
			if (path === "fail") return send(500, { error: "boom" });
			if (path === "slow")
				return wait(1500).then(() => send(200, { ok: true }));
			if (path === "heavy") return send(200, { data: "x".repeat(600_000) });
			if (path === "search") {
				await wait(100 + Math.random() * 600);
				return send(200, { q: url.searchParams.get("q"), results: [] });
			}
			await wait(150);
			send(200, { path, at: Date.now() });
		});
	},
});
