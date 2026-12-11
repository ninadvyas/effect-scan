import { start } from "effect-scan";

/** The real effect-scan, with its overlay and toolbar, running on this page. */
export const engine = start({ ui: true });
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
export const api = (path: string, ms: number) =>
	fetch(`/demo-api/${path}${path.includes("?") ? "&" : "?"}ms=${ms}`).then(
		(r) => r.json(),
	);
