import {
	getDisplayName,
	getFiberFromHostInstance,
	getFiberId,
	instrument,
	isCompositeFiber,
} from "bippy";
import { currentContext } from "./context";
import { isReadingSources } from "./dep-names";
import { type EffectRun, getCurrentEffect } from "./effects";
import { fail } from "./guard";
import { createNetworkRules } from "./network-rules";
import type { FindingInput, RequestEvent, Store } from "./store";

/** One request seen by the fetch / XHR patch. Internal fields never reach the store. */
export interface TracedRequest {
	id: number;
	method: string;
	/** Display URL: same-origin requests as path + query, secret-looking query values redacted. */
	url: string;
	/** Absolute URL, used to join PerformanceResourceTiming. */
	abs: string;
	start: number;
	end: number | null;
	status: number | null;
	error?: string;
	aborted: boolean;
	size: number | null;
	/** Short hash of the body: "" when there is none, null when it can't be read (FormData, streams). */
	bodyHash: string | null;
	signal: AbortSignal | null;
	/** The effect whose body made the request (sync only). */
	run: EffectRun | null;
	component: string | null;
	fiberId: number | null;
	via: RequestEvent["via"];
	effect: number | null;
	/** User event that led to the request (`click`, `submit`, ...). */
	event?: string;
	/** First app frame of the call stack, `file:line`. */
	initiator?: string;
	/** Data library on the stack: axios, ky, swr, @tanstack/... */
	library?: string;
	/** Query / SWR key that made the request, from an adapter. */
	query?: string;
	/** Why the adapter fetched: mount, focus, invalidate, interval, ... */
	cause?: string;
}

type Phase = "start" | "end" | "size";
type Sink = (req: TracedRequest, phase: Phase) => void;

const now = () => performance.now();
// Captured before anyone patches it (cleanup.ts does), so our own XHR listeners stay invisible.
const listen = globalThis.EventTarget?.prototype.addEventListener;

const hash = (s: string) => {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(36);
};
const hashBody = (body: unknown): string | null => {
	if (body == null) return "";
	if (typeof body === "string") return hash(body);
	if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams)
		return hash(String(body));
	return null;
};

const SECRET = /token|key|secret|pass|auth|sig|session/i;
const parseUrl = (raw: string) => {
	try {
		const here = typeof location !== "undefined" ? location : null;
		const u = new URL(raw, here?.href ?? "http://localhost/");
		const abs = u.href;
		for (const k of [...u.searchParams.keys()])
			if (SECRET.test(k)) u.searchParams.set(k, "redacted");
		return {
			abs,
			url: u.origin === here?.origin ? `${u.pathname}${u.search}` : u.href,
		};
	} catch {
		return { abs: raw, url: raw };
	}
};

// Chrome `at fn (url:1:2)` / `at url:1:2`, Firefox and Safari `fn@url:1:2`.
const FRAME = /(?:^|[\s(@])((?:[a-z][\w+.-]*:\/\/|\/)[^\s()]+):(\d+):\d+\)?$/;
const frameOf = (line: string) => {
	const m = FRAME.exec(line.trim());
	return m ? { file: (m[1] as string).replace(/\?.*$/, ""), line: m[2] } : null;
};
// Our own file (the bundle in dist, network.ts in source), so its frames can be skipped.
const selfFile = (() => {
	for (const line of (new Error().stack ?? "").split("\n").slice(1)) {
		const f = frameOf(line);
		if (f) return f.file;
	}
	return null;
})();
// `node_modules/axios/`, Vite's `.vite/deps/axios.js`, Turbopack chunks `node_modules_axios_lib_..._.js`.
const LIBRARY =
	/node_modules(?:\/(?:\.vite\/deps\/)?|_)(axios|ky|swr|@tanstack[/_][a-z-]+)(?=[/._])/;
const libraryOf = (file: string) =>
	LIBRARY.exec(file)?.[1]?.replace("@tanstack_", "@tanstack/");

/**
 * First app frame (`/src/App.tsx:12`) and the data library on the way to it, from a stack
 * string in Chrome, Firefox or Safari format. Frames in `skip` files and node_modules are not app frames.
 */
export const parseStack = (stack: string, skip: (string | null)[] = []) => {
	let initiator: string | undefined;
	let library: string | undefined;
	for (const line of stack.split("\n")) {
		const f = frameOf(line);
		if (!f || skip.includes(f.file)) continue;
		library ??= libraryOf(f.file);
		if (/node_modules[/_]/.test(f.file)) continue;
		const path = f.file.replace(/^[a-z][\w+.-]*:\/\/[^/]*/, "");
		initiator = `${path}:${f.line}`;
		break;
	}
	return { initiator, library };
};
const fromStack = (skip?: string) =>
	parseStack(new Error().stack ?? "", [selfFile, skip ?? null]);

type Owner = { component: string; fiberId: number; event: string };
let currentEvent: Owner | null = null;
const EVENTS = ["click", "submit", "input", "change", "keydown", "pointerup"];
const onUserEvent = (e: Event) => {
	try {
		let fiber = getFiberFromHostInstance(e.target);
		while (fiber && !isCompositeFiber(fiber)) fiber = fiber.return;
		const owner = fiber
			? {
					component: getDisplayName(fiber.type) ?? "Anonymous",
					fiberId: getFiberId(fiber),
					event: e.type,
				}
			: null;
		currentEvent = owner;
		// ponytail: holds until the next macrotask, so requests after an `await` in the handler fall back to the stack.
		setTimeout(() => {
			if (currentEvent === owner) currentEvent = null;
		}, 0);
	} catch (e) {
		fail(e);
	}
};

const attribute = (skip?: string) => {
	const { initiator, library } = fromStack(skip);
	const run = getCurrentEffect();
	const ctx = currentContext();
	const base = {
		run,
		initiator,
		library: ctx?.library ?? library,
		...(ctx?.query === undefined ? {} : { query: ctx.query }),
		...(ctx?.cause === undefined ? {} : { cause: ctx.cause }),
	};
	if (run)
		return {
			...base,
			via: "effect" as const,
			component: run.component,
			fiberId: getFiberId(run.fiber),
			effect: run.index,
		};
	if (currentEvent)
		return {
			...base,
			via: "event" as const,
			component: currentEvent.component,
			fiberId: currentEvent.fiberId,
			effect: null,
			event: currentEvent.event,
		};
	if (ctx?.component)
		return {
			...base,
			via: "query" as const,
			component: ctx.component,
			fiberId: ctx.fiberId ?? null,
			effect: null,
		};
	return {
		...base,
		via: initiator ? ("stack" as const) : null,
		component: null,
		fiberId: null,
		effect: null,
	};
};

const sinks = new Set<Sink>();
const emit = (req: TracedRequest, phase: Phase) => {
	for (const sink of sinks) {
		try {
			sink(req, phase);
		} catch (e) {
			fail(e);
		}
	}
};

type Captured = ReturnType<typeof attribute>;
// Owners captured when an HTTP client was called, for requests it starts after an async hop.
const pending: { method: string; path: string; owner: Captured; at: number }[] =
	[];
const PENDING_MS = 30_000;
const expectRequest = (
	method: string,
	url: string,
	library?: string,
	skip?: string,
) => {
	const path = url.replace(/[?#].*$/, "").replace(/^\.?\//, "");
	if (!path) return;
	const owner = attribute(skip);
	if (library) owner.library = library;
	pending.push({ method: method.toUpperCase(), path, owner, at: now() });
	if (pending.length > 100) pending.shift();
};
const claim = (method: string, abs: string) => {
	const base = abs.replace(/[?#].*$/, "");
	const t = now();
	const i = pending.findIndex(
		(p) =>
			t - p.at < PENDING_MS &&
			p.method === method &&
			(base === p.path || base.endsWith(`/${p.path}`)),
	);
	return i < 0 ? null : (pending.splice(i, 1)[0] as (typeof pending)[0]).owner;
};

// Recent requests still waiting for their resource timing entry.
const unsized: TracedRequest[] = [];
let nextId = 1;

const begin = (
	method: string,
	rawUrl: string,
	bodyHash: string | null,
	signal: AbortSignal | null,
): TracedRequest => {
	const m = method.toUpperCase();
	const u = parseUrl(rawUrl);
	const live = attribute();
	const claimed = claim(m, u.abs);
	// A live effect / event / adapter owner wins; else the owner captured when the client was called.
	const owner =
		claimed && (live.via === "stack" || live.via === null)
			? { ...claimed, library: claimed.library ?? live.library }
			: live;
	const req: TracedRequest = {
		id: nextId++,
		method: m,
		...u,
		start: now(),
		end: null,
		status: null,
		aborted: false,
		size: null,
		bodyHash,
		signal,
		...owner,
	};
	unsized.push(req);
	if (unsized.length > 200) unsized.shift();
	emit(req, "start");
	return req;
};

const finish = (req: TracedRequest, status: number | null, error?: unknown) => {
	try {
		if (req.end !== null) return;
		req.end = now();
		req.status = status;
		if (status === null) {
			const e = error as { name?: string; message?: string } | undefined;
			req.aborted = e?.name === "AbortError" || !!req.signal?.aborted;
			req.error = req.aborted
				? "aborted"
				: String(e?.message || error || "network error");
		}
		emit(req, "end");
	} catch (e) {
		fail(e);
	}
};

const joinTiming = (entry: PerformanceResourceTiming) => {
	const i = unsized.findIndex(
		(r) => r.abs === entry.name && Math.abs(entry.startTime - r.start) < 100,
	);
	if (i < 0) return;
	const req = unsized[i] as TracedRequest;
	unsized.splice(i, 1);
	const size = entry.transferSize || entry.encodedBodySize;
	if (!size) return;
	req.size = size;
	emit(req, "size");
};

const fetchInfo = (input: unknown, init?: RequestInit) => {
	const isRequest = typeof Request !== "undefined" && input instanceof Request;
	const method = init?.method ?? (isRequest ? input.method : "GET");
	return {
		method,
		url: isRequest ? input.url : String(input),
		// A Request's own body can't be read without consuming it.
		bodyHash:
			init?.body != null
				? hashBody(init.body)
				: isRequest && !/^(GET|HEAD)$/i.test(method)
					? null
					: "",
		signal: init?.signal ?? null,
	};
};

// Script and source-map files we fetch ourselves to read dependency names.
const isOwnFetch = (method: string, url: string) =>
	isReadingSources() &&
	/^GET$/i.test(method) &&
	/\.(m?[jt]sx?|map)([?#]|$)/.test(url);

let restore: (() => void) | null = null;
const install = () => {
	const undo: (() => void)[] = [];
	const g = globalThis as { fetch?: typeof fetch };
	const origFetch = g.fetch;
	if (typeof origFetch === "function") {
		g.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
			let req: TracedRequest | null = null;
			try {
				const i = fetchInfo(args[0], args[1]);
				if (!isOwnFetch(i.method, i.url))
					req = begin(i.method, i.url, i.bodyHash, i.signal);
			} catch (e) {
				fail(e);
			}
			let p: Promise<Response>;
			try {
				p = Reflect.apply(origFetch, this, args);
			} catch (e) {
				if (req) finish(req, null, e);
				throw e;
			}
			if (!req || typeof p?.then !== "function") return p;
			const r = req;
			// A derived promise (not a side .then) keeps the host's unhandled-rejection behaviour.
			return p.then(
				(res) => {
					finish(r, res?.status ?? null);
					return res;
				},
				(e) => {
					finish(r, null, e);
					throw e;
				},
			);
		} as typeof fetch;
		undo.push(() => {
			g.fetch = origFetch;
		});
	}

	const proto = globalThis.XMLHttpRequest?.prototype;
	if (proto && listen) {
		const opened = new WeakMap<
			XMLHttpRequest,
			{ method: string; url: string }
		>();
		const { open, send } = proto;
		proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
			try {
				opened.set(this, { method: String(args[0]), url: String(args[1]) });
			} catch (e) {
				fail(e);
			}
			return (open as (...a: unknown[]) => void).apply(this, args);
		} as typeof open;
		proto.send = function (
			this: XMLHttpRequest,
			body?: Document | XMLHttpRequestBodyInit | null,
		) {
			let req: TracedRequest | null = null;
			try {
				const info = opened.get(this);
				if (info) {
					const r = begin(info.method, info.url, hashBody(body), null);
					req = r;
					listen.call(this, "abort", () => {
						r.aborted = true;
					});
					listen.call(this, "loadend", () =>
						this.status
							? finish(r, this.status)
							: finish(r, null, r.aborted ? { name: "AbortError" } : undefined),
					);
				}
			} catch (e) {
				fail(e);
			}
			try {
				return send.call(this, body);
			} catch (e) {
				if (req) finish(req, null, e);
				throw e;
			}
		};
		undo.push(() => {
			proto.open = open;
			proto.send = send;
		});
	}

	const PO = globalThis.PerformanceObserver;
	if (typeof PO === "function") {
		try {
			const observer = new PO((list) => {
				try {
					for (const entry of list.getEntries())
						joinTiming(entry as PerformanceResourceTiming);
				} catch (e) {
					fail(e);
				}
			});
			observer.observe({ type: "resource" });
			undo.push(() => observer.disconnect());
		} catch {}
	}

	if (typeof document !== "undefined" && listen) {
		try {
			for (const type of EVENTS) listen.call(document, type, onUserEvent, true);
			undo.push(() => {
				for (const type of EVENTS)
					document.removeEventListener(type, onUserEvent, true);
			});
		} catch {}
	}

	const g2 = globalThis as { __EFFECT_SCAN_NET__?: unknown };
	g2.__EFFECT_SCAN_NET__ = { expect: expectRequest };
	undo.push(() => {
		g2.__EFFECT_SCAN_NET__ = undefined;
	});

	restore = () => {
		for (const u of undo.reverse()) u();
		unsized.length = 0;
		pending.length = 0;
		currentEvent = null;
	};
};

/** Receive every request. Patches fetch / XHR while at least one subscriber is alive. */
export const traceRequests = (sink: Sink) => {
	sinks.add(sink);
	if (!restore) install();
	return () => {
		if (!sinks.delete(sink) || sinks.size || !restore) return;
		restore();
		restore = null;
	};
};

/** Feeds every request into the store as a RequestEvent, updated in place when it finishes. */
export const createNetworkTracer = ({
	store,
	add = (f) => store.addFinding(f),
}: {
	store: Store;
	/** Where N-rule findings go. Default: straight into the store. */
	add?: (finding: FindingInput) => void;
}) => {
	const events = new WeakMap<TracedRequest, RequestEvent>();
	const rules = createNetworkRules({ add, getFindings: store.getFindings });
	// N8 needs to know when a component that fired a request goes away.
	const unhook = instrument({
		onCommitFiberUnmount(_id, fiber) {
			try {
				if (isCompositeFiber(fiber)) rules.unmounted(getFiberId(fiber));
			} catch (e) {
				fail(e);
			}
		},
	});
	const stop = traceRequests((req, phase) => {
		try {
			rules.observe(req, phase);
		} catch (e) {
			fail(e);
		}
		if (phase === "start") {
			const event: RequestEvent = {
				type: "request",
				at: req.start,
				id: req.id,
				method: req.method,
				url: req.url,
				status: null,
				duration: null,
				size: null,
				component: req.component,
				fiberId: req.fiberId,
				via: req.via,
				effect: req.effect,
			};
			if (req.event) event.event = req.event;
			if (req.initiator) event.initiator = req.initiator;
			if (req.library) event.library = req.library;
			if (req.query) event.query = req.query;
			if (req.cause) event.cause = req.cause;
			events.set(req, event);
			store.push(event);
			return;
		}
		const event = events.get(req);
		if (!event) return;
		event.status = req.status;
		event.duration = req.end === null ? null : req.end - req.start;
		event.size = req.size;
		if (req.error) event.error = req.error;
		store.touch();
	});
	return {
		stop() {
			stop();
			unhook();
		},
		/** Tell the N5 rule a passive effect body just ran. */
		effectRan(run: EffectRun) {
			try {
				rules.effectRan(run);
			} catch (e) {
				fail(e);
			}
		},
	};
};
