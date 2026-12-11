// Pure data: also bundled into the CLI.
export type RuleId =
	| "E1"
	| "E2"
	| "E3"
	| "E4"
	| "E5"
	| "E6"
	| "E7"
	| "E8"
	| "N1"
	| "N2"
	| "N3"
	| "N4"
	| "N5"
	| "N6"
	| "N7"
	| "N8"
	| "N9";
export type Severity = "error" | "warning" | "info";

export const RULES: Record<
	RuleId,
	{ name: string; severity: Severity; fix: string }
> = {
	E1: {
		name: "runs-every-render",
		severity: "warning",
		fix: "Add a dependency array, or move the work out of the effect.",
	},
	E2: {
		name: "unstable-dep",
		severity: "warning",
		fix: "Memoize the value with useMemo / useCallback where it is created, or depend on its primitive fields.",
	},
	E3: {
		name: "effect-loop",
		severity: "error",
		fix: "The effect sets state that changes its own dependencies. Guard the update or derive the value during render.",
	},
	E4: {
		name: "cascading-render",
		severity: "info",
		fix: "This effect sets state on every run, causing an extra render. Compute the value during render instead.",
	},
	E5: {
		name: "missing-cleanup",
		severity: "warning",
		fix: "Return a cleanup function that removes the listener / clears the interval / disconnects the observer.",
	},
	E6: {
		name: "strict-mode-double",
		severity: "info",
		fix: "StrictMode ran this mount effect twice. Make sure its side effects are cleaned up (abort requests, remove listeners).",
	},
	E7: {
		name: "slow-effect",
		severity: "warning",
		fix: "The effect body blocks the main thread. Move heavy work off the effect or split it.",
	},
	E8: {
		name: "layout-effect-update",
		severity: "info",
		fix: "useLayoutEffect set state, forcing a sync re-render before paint. Use useEffect unless you measure layout.",
	},
	N1: {
		name: "duplicate-request",
		severity: "warning",
		fix: "Deduplicate: share one request (a query cache) or abort the previous one.",
	},
	N2: {
		name: "waterfall",
		severity: "warning",
		fix: "These requests run one after another. Start them in parallel or fetch them in one call.",
	},
	N3: {
		name: "n-plus-one",
		severity: "warning",
		fix: "Many requests to the same route. Batch them into one request.",
	},
	N4: {
		name: "effect-driven-refetch",
		severity: "warning",
		fix: "A noisy effect keeps refetching. Fix the effect's dependencies first.",
	},
	N5: {
		name: "race",
		severity: "warning",
		fix: "The effect re-ran before its request finished. Abort the old request in the cleanup (AbortController).",
	},
	N6: {
		name: "failed-or-slow",
		severity: "warning",
		fix: "Check the request: it failed or took over 1s.",
	},
	N7: {
		name: "heavy-response",
		severity: "info",
		fix: "The response is large. Paginate, filter on the server, or compress.",
	},
	N8: {
		name: "after-unmount",
		severity: "info",
		fix: "The response arrived after the component unmounted. Abort it in the effect cleanup.",
	},
	N9: {
		name: "refetch-storm",
		severity: "warning",
		fix: "The same query refetched many times in a few seconds. Find what keeps triggering it (invalidation in an effect, focus, a short interval) and raise staleTime or remove the trigger.",
	},
};
