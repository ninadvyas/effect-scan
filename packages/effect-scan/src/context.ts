/** Set by library adapters (TanStack Query, SWR) around code that may start a request. */
export interface RequestContext {
	query?: string;
	cause?: string;
	library?: string;
	/** Component that uses the query, when known. */
	component?: string;
	fiberId?: number;
}
// On globalThis so an adapter from the npm package reaches a tracer from the script-tag bundle.
const slot = globalThis as { __EFFECT_SCAN_CONTEXT__?: RequestContext | null };
/** Runs `fn` with `ctx` attached to every request it starts synchronously. */
export const withRequestContext = <T>(ctx: RequestContext, fn: () => T): T => {
	const prev = slot.__EFFECT_SCAN_CONTEXT__;
	slot.__EFFECT_SCAN_CONTEXT__ = ctx;
	try {
		return fn();
	} finally {
		slot.__EFFECT_SCAN_CONTEXT__ = prev;
	}
};

export const currentContext = () => slot.__EFFECT_SCAN_CONTEXT__ ?? null;

/** Short printable form of a query / SWR key. */
export const keyLabel = (key: unknown, fallback = "?") => {
	try {
		const s = typeof key === "string" ? key : JSON.stringify(key);
		if (s === undefined) return fallback;
		return s.length > 80 ? `${s.slice(0, 77)}...` : s;
	} catch {
		return fallback;
	}
};

type Renderer = { getCurrentFiber?: () => { type?: unknown } | null };
const hook = () =>
	(
		globalThis as {
			__REACT_DEVTOOLS_GLOBAL_HOOK__?: { renderers?: Map<unknown, Renderer> };
		}
	).__REACT_DEVTOOLS_GLOBAL_HOOK__;
/** Name of the component React is rendering right now (dev builds expose it to devtools). */
export const renderingComponent = (): string | null => {
	for (const r of hook()?.renderers?.values() ?? []) {
		try {
			const type = r.getCurrentFiber?.()?.type as
				| { displayName?: string; name?: string; render?: { name?: string } }
				| undefined;
			const name = type?.displayName || type?.name || type?.render?.name;
			if (name) return name;
		} catch {}
	}
	return null;
};
