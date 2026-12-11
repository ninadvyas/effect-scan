// Fake API for the live demos: /demo-api/<name> answers with JSON after a realistic delay.
const DELAY = { me: 220, folder: 260, tree: 300 };
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
	const url = new URL(e.request.url);
	if (!url.pathname.startsWith("/demo-api/")) return;
	const ms = DELAY[url.pathname.split("/")[2]] ?? 200;
	const body = JSON.stringify({
		path: url.pathname,
		id: url.searchParams.get("id"),
	});
	e.respondWith(
		new Promise((resolve) =>
			setTimeout(
				() =>
					resolve(
						new Response(body, {
							headers: { "content-type": "application/json" },
						}),
					),
				ms,
			),
		),
	);
});
