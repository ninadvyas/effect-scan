import { type RequestContext, withRequestContext } from "./context";

/** The parts of a TanStack Query `Query` we touch (v4 and v5). */
interface QueryLike {
	queryKey: readonly unknown[];
	queryHash: string;
	state: { dataUpdatedAt: number };
	observers?: { options?: { refetchInterval?: unknown } }[];
	fetch: (...args: unknown[]) => unknown;
	addObserver: (...args: unknown[]) => unknown;
}
/** The parts of a `QueryClient` we touch. Structural, so @tanstack/query-core stays optional. */
export interface QueryClientLike {
	getQueryCache(): object;
}
interface CacheLike {
	build: (...args: unknown[]) => unknown;
	getAll: () => unknown[];
}

type Fn = (...args: unknown[]) => unknown;

/** Why a fetch is happening, set around the library entry points that can start one. */
let cause: string | null = null;
const as = <T>(c: string, fn: () => T): T => {
	if (cause) return fn();
	cause = c;
	try {
		return fn();
	} finally {
		cause = null;
	}
};

/** Wraps `obj[key]` so it runs with a fetch cause. Returns the undo. */
const wrap = (obj: object, key: string, c: string) => {
	const target = obj as Record<string, Fn>;
	const orig = target[key];
	if (typeof orig !== "function") return () => {};
	target[key] = function (this: unknown, ...args: unknown[]) {
		return as(c, () => orig.apply(this, args));
	};
	return () => {
		target[key] = orig;
	};
};

const label = (key: readonly unknown[], hash: string) => {
	try {
		const s = JSON.stringify(key);
		return s.length > 80 ? `${s.slice(0, 77)}...` : s;
	} catch {
		return hash;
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

// Component that last rendered with each query (useQuery builds it every render).
const users = new WeakMap<object, { component: string }>();
// A query whose observer just subscribed: its next fetch is a mount fetch.
let mounting: object | null = null;
let patched = new WeakSet<object>();
const undoProto: (() => void)[] = [];

const patchObserver = (observer: unknown) => {
	const proto = observer && Object.getPrototypeOf(observer);
	if (!proto || patched.has(proto)) return;
	patched.add(proto);
	undoProto.push(wrap(proto, "refetch", "refetch"));
};

const patchQuery = (query: unknown) => {
	const proto = (query && Object.getPrototypeOf(query)) as QueryLike | null;
	if (!proto || patched.has(proto) || typeof proto.fetch !== "function") return;
	patched.add(proto);
	undoProto.push(wrap(proto, "onFocus", "focus"));
	undoProto.push(wrap(proto, "onOnline", "reconnect"));
	const { fetch, addObserver } = proto;
	proto.addObserver = function (this: QueryLike, ...args: unknown[]) {
		try {
			patchObserver(args[0]);
			mounting = this;
			queueMicrotask(() => {
				if (mounting === this) mounting = null;
			});
		} catch {}
		return addObserver.apply(this, args);
	};
	proto.fetch = function (this: QueryLike, ...args: unknown[]) {
		let ctx: RequestContext | null = null;
		try {
			const why =
				cause ??
				(mounting === this
					? "mount"
					: this.observers?.some((o) => o.options?.refetchInterval)
						? "interval"
						: this.state.dataUpdatedAt
							? "refetch"
							: "mount");
			if (mounting === this) mounting = null;
			ctx = {
				query: label(this.queryKey, this.queryHash),
				cause: why,
				library: "@tanstack/query",
				...users.get(this),
			};
		} catch {}
		return ctx
			? withRequestContext(ctx, () => fetch.apply(this, args))
			: fetch.apply(this, args);
	};
	undoProto.push(() => {
		proto.fetch = fetch;
		proto.addObserver = addObserver;
	});
};

let clients = 0;

/**
 * Labels every request a TanStack Query client makes with its query key and why it fetched
 * (mount, focus, reconnect, invalidate, refetch, interval, prefetch), and links it to the
 * component that uses the query. Feeds the N9 refetch-storm rule. Returns an undo function.
 *
 * ```ts
 * import { trackQueryClient } from "effect-scan/tanstack-query";
 * const queryClient = new QueryClient();
 * if (import.meta.env.DEV) trackQueryClient(queryClient);
 * ```
 */
export const trackQueryClient = (client: QueryClientLike) => {
	const undo: (() => void)[] = [];
	try {
		const cache = client.getQueryCache() as CacheLike;
		for (const q of cache.getAll()) patchQuery(q);
		const build = cache.build;
		cache.build = function (this: unknown, ...args: unknown[]) {
			const query = build.apply(this, args);
			try {
				patchQuery(query);
				const component = renderingComponent();
				if (component && query && typeof query === "object")
					users.set(query, { component });
			} catch {}
			return query;
		};
		undo.push(() => {
			cache.build = build;
		});
		for (const [key, c] of [
			["invalidateQueries", "invalidate"],
			["refetchQueries", "refetch"],
			["resetQueries", "reset"],
			["fetchQuery", "prefetch"],
			["prefetchQuery", "prefetch"],
			["ensureQueryData", "prefetch"],
		] as const)
			undo.push(wrap(client, key, c));
		clients++;
	} catch {}
	let done = false;
	return () => {
		if (done) return;
		done = true;
		for (const u of undo.reverse()) u();
		if (--clients > 0) return;
		for (const u of undoProto.reverse()) u();
		undoProto.length = 0;
		patched = new WeakSet();
	};
};
