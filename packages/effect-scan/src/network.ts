import type { RequestEvent, Store } from "./store";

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

const sinks = new Set<Sink>();
const emit = (req: TracedRequest, phase: Phase) => {
	for (const sink of sinks) {
		try {
			sink(req, phase);
		} catch {}
	}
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
	const req: TracedRequest = {
		id: nextId++,
		method: method.toUpperCase(),
		...parseUrl(rawUrl),
		start: now(),
		end: null,
		status: null,
		aborted: false,
		size: null,
		bodyHash,
		signal,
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
	} catch {}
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
				req = begin(i.method, i.url, i.bodyHash, i.signal);
			} catch {}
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
			} catch {}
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
			} catch {}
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
				for (const entry of list.getEntries())
					joinTiming(entry as PerformanceResourceTiming);
			});
			observer.observe({ type: "resource" });
			undo.push(() => observer.disconnect());
		} catch {}
	}

	restore = () => {
		for (const u of undo.reverse()) u();
		unsized.length = 0;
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
export const createNetworkTracer = ({ store }: { store: Store }) => {
	const events = new WeakMap<TracedRequest, RequestEvent>();
	const stop = traceRequests((req, phase) => {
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
				component: null,
				fiberId: null,
				via: null,
				effect: null,
			};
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
	return { stop };
};
