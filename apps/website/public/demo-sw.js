// Fake API for the live demos: /demo-api/<name>?ms=<delay> answers with JSON after a delay.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
	const url = new URL(e.request.url);
	if (!url.pathname.startsWith("/demo-api/")) return;
	const ms = Math.min(Number(url.searchParams.get("ms")) || 200, 3000);
	const body = JSON.stringify({ path: url.pathname, id: url.searchParams.get("id") });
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
