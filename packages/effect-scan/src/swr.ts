import { keyLabel, renderingComponent, withRequestContext } from "./context";

type Fetcher = (...args: unknown[]) => unknown;
// biome-ignore lint/suspicious/noExplicitAny: has to fit SWR's generic Middleware type without importing it
type Hook = (key: any, fetcher: any, config: any) => any;

// Keys fetched before: the first fetch of a key is its mount fetch.
const seen = new Set<string>();

// SWR revalidates in a setTimeout after focus / online, so remember when those happened.
const last = { focus: -1e9, online: -1e9 };
let listening = false;
const listen = () => {
	if (listening || typeof window === "undefined") return;
	listening = true;
	const mark = (k: keyof typeof last) => () => {
		last[k] = performance.now();
	};
	window.addEventListener("focus", mark("focus"), true);
	window.addEventListener("online", mark("online"), true);
	document.addEventListener(
		"visibilitychange",
		() => {
			if (document.visibilityState === "visible")
				last.focus = performance.now();
		},
		true,
	);
};
const RECENT = 100;

const causeOf = (label: string, config: { refreshInterval?: unknown }) => {
	if (!seen.has(label)) return "mount";
	const t = performance.now();
	if (t - last.focus < RECENT) return "focus";
	if (t - last.online < RECENT) return "reconnect";
	return config?.refreshInterval ? "interval" : "revalidate";
};

/**
 * SWR middleware: labels each request with its SWR key, why SWR fetched (mount, focus,
 * reconnect, interval, revalidate) and the component using it. Best effort for the cause.
 *
 * ```tsx
 * import { effectScanSWR } from "effect-scan/swr";
 * <SWRConfig value={{ use: [effectScanSWR] }}>...</SWRConfig>
 * ```
 */
export const effectScanSWR =
	(useSWRNext: Hook): Hook =>
	(key, fetcher, config) => {
		let component: string | undefined;
		try {
			listen();
			component = renderingComponent() ?? undefined;
		} catch {}
		const tracked: Fetcher = (...args) => {
			let ctx = null;
			try {
				const label = keyLabel(args.length === 1 ? args[0] : args);
				ctx = {
					query: label,
					cause: causeOf(label, config),
					library: "swr",
					component,
				};
				seen.add(label);
			} catch {}
			return ctx
				? withRequestContext(ctx, () => (fetcher as Fetcher)(...args))
				: (fetcher as Fetcher)(...args);
		};
		return useSWRNext(
			key,
			typeof fetcher === "function" ? tracked : fetcher,
			config,
		);
	};
