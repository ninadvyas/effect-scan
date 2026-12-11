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
