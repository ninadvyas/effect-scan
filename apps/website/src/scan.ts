import { start } from "effect-scan";

const nativeOpen = XMLHttpRequest.prototype.open;

/** The real effect-scan, with its overlay and toolbar, running on this page. */
export const engine = start({ ui: true, production: true });

// Keep this site's own visit counter (Cloudflare) out of the demo's request list.
const tracedOpen = XMLHttpRequest.prototype.open as (...a: unknown[]) => void;
XMLHttpRequest.prototype.open = function (
	this: XMLHttpRequest,
	...args: unknown[]
) {
	const own = String(args[1]).startsWith("https://cloudflareinsights.com/");
	return (own ? (nativeOpen as typeof tracedOpen) : tracedOpen).apply(
		this,
		args,
	);
} as typeof nativeOpen;
export const store = engine.store;

let ready: Promise<boolean> | null = null;
/** Resolves once the demo service worker (fake API with delays) controls the page. */
export const apiReady = () => {
	ready ??= new Promise<boolean>((resolve) => {
		const sw = navigator.serviceWorker;
		if (!sw) return resolve(false);
		if (sw.controller) return resolve(true);
		sw.register("/demo-sw.js").catch(() => resolve(false));
		sw.addEventListener("controllerchange", () => resolve(true));
		setTimeout(() => resolve(!!sw.controller), 4000);
	});
	return ready;
};
export const api = (path: string) =>
	fetch(`/demo-api/${path}`).then((r) => r.json());

// Register before any component mounts, so no effect owns the listener.
apiReady();
