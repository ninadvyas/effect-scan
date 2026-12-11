import type { EffectRun } from "./effects";
import { effectKey } from "./loops";
import type { TracedRequest } from "./network";
import type { Finding, FindingInput } from "./store";

const ID =
	/^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,})$/i;
/** `/api/users/42?x=1` → `/api/users/:id` */
export const routeOf = (url: string) =>
	url
		.replace(/[?#].*$/, "")
		.split("/")
		.map((seg) => (ID.test(seg) ? ":id" : seg))
		.join("/");

/** Who fired the request, for messages. */
const who = (r: TracedRequest) => {
	if (r.via === "query") return `query ${r.query} in \`${r.component}\``;
	if (r.via === "effect" && r.effect !== null)
		return `\`useEffect #${r.effect + 1} in ${r.component}\``;
	if (r.via === "event") return `the ${r.event} handler in \`${r.component}\``;
	return r.initiator ? `\`${r.initiator}\`` : "unknown code";
};
const ms = (n: number) => `${Math.round(n)}ms`;
const kb = (n: number) => `${Math.round(n / 1024)}KB`;

const WINDOW = 1000;
const SLOW = 1000;
const HEAVY = 500_000;
const BURST = 5;
/** N2: a request starting this soon after the previous one ended is "from its result". */
const CHAIN_GAP = 50;
const SAVEABLE = 300;
const NOISY = ["E1", "E2", "E3"] as const;
/** N9: this many fetches of one query key within STORM_WINDOW. */
const STORM = 5;
const STORM_WINDOW = 2000;

/** Network rules over the live request stream. Feed it every request phase. */
export const createNetworkRules = ({
	add,
	getFindings = () => [],
}: {
	add: (f: FindingInput) => void;
	getFindings?: () => Finding[];
}) => {
	let recent: TracedRequest[] = [];
	const chains = new WeakMap<TracedRequest, TracedRequest[]>();
	const unmountedAt = new WeakMap<TracedRequest, number>();
	const raced = new WeakSet<TracedRequest>();
	const inflight = new Set<TracedRequest>();
	const finding = (
		rule: FindingInput["rule"],
		r: TracedRequest,
		suffix: string,
		message: string,
		evidence: Record<string, unknown>,
	) => {
		const component = r.component ?? r.initiator ?? "unknown";
		add({
			rule,
			key: `${component}:${r.method} ${routeOf(r.url)}${suffix}`,
			component,
			effect: r.effect ?? undefined,
			message,
			evidence: { method: r.method, url: r.url, via: r.via, ...evidence },
		});
	};

	const onStart = (r: TracedRequest) => {
		recent = recent.filter(
			(o) => o.end === null || r.start - o.start < 5 * WINDOW,
		);
		recent.push(r);
		if (recent.length > 500) recent.shift();

		// E6: StrictMode ran a mount effect twice (same run) and it repeated a request it didn't abort.
		const strictTwin =
			r.run?.reason === "mount"
				? recent.find(
						(o) =>
							o !== r &&
							o.run === r.run &&
							o.method === r.method &&
							o.abs === r.abs &&
							!o.aborted &&
							!o.signal?.aborted,
					)
				: undefined;
		if (strictTwin && r.run)
			add({
				rule: "E6",
				key: `${r.run.component}#${r.run.index}`,
				component: r.run.component,
				effect: r.run.index,
				fiber: r.run.fiber,
				message: `StrictMode ran ${who(r)} twice on mount and it sent ${r.method} ${r.url} both times without aborting the first.`,
				evidence: { method: r.method, url: r.url },
			});

		// N1: same method + url + body, in flight together or within 1s.
		// A StrictMode twin is E6, not a duplicate.
		if (r.bodyHash !== null) {
			const same = recent.filter(
				(o) =>
					o !== strictTwin &&
					!o.aborted &&
					!o.signal?.aborted &&
					o.method === r.method &&
					o.abs === r.abs &&
					o.bodyHash === r.bodyHash &&
					(o.end === null || r.start - o.start <= WINDOW),
			);
			if (same.length > 1) {
				const span = r.start - (same[0] as TracedRequest).start;
				const sources = [...new Set(same.map(who))];
				finding(
					"N1",
					r,
					"",
					sources.length === 1
						? `${who(r)} fired ${r.method} ${r.url} ${same.length}× within ${ms(span)}.`
						: `${r.method} ${r.url} was requested ${same.length}× within ${ms(span)} by ${sources.join(", ")}.`,
					{ count: same.length, spanMs: Math.round(span) },
				);
			}
		}

		// N2: started right after a request from the same component finished.
		if (r.component) {
			const prev = [...recent]
				.reverse()
				.find(
					(o) =>
						o !== r &&
						o.component === r.component &&
						o.end !== null &&
						!o.aborted &&
						r.start >= o.end &&
						r.start - o.end <= CHAIN_GAP,
				);
			if (prev) chains.set(r, [...(chains.get(prev) ?? [prev]), r]);
		}

		// N4: an effect already flagged as noisy keeps firing requests.
		if (r.via === "effect" && r.effect !== null) {
			const slot = `${r.component}#${r.effect}`;
			const ids = new Set(getFindings().map((f) => f.id));
			const flags = NOISY.filter((rule) => ids.has(`${rule}:${slot}`));
			if (flags.length)
				add({
					rule: "N4",
					key: slot,
					component: r.component ?? "unknown",
					effect: r.effect,
					message: `${who(r)} fired ${r.method} ${r.url} again; the effect is flagged ${flags.join(", ")}, so fix its dependencies first.`,
					evidence: { method: r.method, url: r.url, flags },
				});
		}

		// N9: one query key fetched again and again (refetch storm).
		if (r.query !== undefined) {
			const same = recent.filter(
				(o) => o.query === r.query && r.start - o.start <= STORM_WINDOW,
			);
			if (same.length >= STORM) {
				const causes = new Map<string, number>();
				for (const o of same)
					causes.set(o.cause ?? "?", (causes.get(o.cause ?? "?") ?? 0) + 1);
				const span = r.start - (same[0] as TracedRequest).start;
				add({
					rule: "N9",
					key: `query:${r.query}`,
					component: r.component ?? r.initiator ?? "unknown",
					message: `Query ${r.query} fetched ${same.length}× within ${ms(span)} (${[...causes].map(([c, n]) => `${c} ×${n}`).join(", ")}).`,
					evidence: {
						query: r.query,
						count: same.length,
						spanMs: Math.round(span),
						causes: Object.fromEntries(causes),
					},
				});
			}
		}

		// N3: many requests to one route pattern (/users/:id) in a 1s burst.
		const route = routeOf(r.url);
		if (route.includes(":id")) {
			const burst = recent.filter(
				(o) =>
					o.method === r.method &&
					r.start - o.start <= WINDOW &&
					routeOf(o.url) === route,
			);
			if (new Set(burst.map((o) => o.abs)).size >= BURST) {
				const span = r.start - (burst[0] as TracedRequest).start;
				finding(
					"N3",
					r,
					"",
					`${who(r)} fired ${burst.length} ${r.method} ${route} requests within ${ms(span)}.`,
					{ route, count: burst.length, spanMs: Math.round(span) },
				);
			}
		}
	};

	const onEnd = (r: TracedRequest) => {
		if (r.aborted || r.end === null) return;
		const duration = r.end - r.start;
		// N8: settled after the component that fired it unmounted.
		const gone = unmountedAt.get(r);
		if (gone !== undefined)
			finding(
				"N8",
				r,
				"",
				`${r.method} ${r.url} from ${who(r)} settled ${ms(r.end - gone)} after \`${r.component}\` unmounted.`,
				{ afterMs: Math.round(r.end - gone) },
			);
		// N2: three or more back-to-back requests that could have run in parallel.
		const chain = chains.get(r);
		if (chain && chain.length >= 3) {
			const first = chain[0] as TracedRequest;
			const serial = r.end - first.start;
			const parallel = Math.max(
				...chain.map((c) => (c.end ?? r.end ?? 0) - c.start),
			);
			if (serial - parallel >= SAVEABLE)
				add({
					rule: "N2",
					key: `${r.component}:${r.method} ${routeOf(first.url)}`,
					component: r.component ?? "unknown",
					message: `\`${r.component}\` ran ${chain.length} requests one after another (${chain.map((c) => `${c.method} ${c.url}`).join(" → ")}) taking ${ms(serial)}; in parallel about ${ms(parallel)}.`,
					evidence: {
						requests: chain.map((c) => `${c.method} ${c.url}`),
						serialMs: Math.round(serial),
						parallelMs: Math.round(parallel),
					},
				});
		}
		// N6: failed or slow.
		if (r.error || (r.status ?? 0) >= 400)
			finding(
				"N6",
				r,
				":failed",
				`${r.method} ${r.url} from ${who(r)} failed (${r.status ?? r.error}).`,
				{ status: r.status, error: r.error },
			);
		else if (duration > SLOW)
			finding(
				"N6",
				r,
				":slow",
				`${r.method} ${r.url} from ${who(r)} took ${ms(duration)}.`,
				{ ms: Math.round(duration) },
			);
	};

	// N7: heavy response.
	const onSize = (r: TracedRequest) => {
		if ((r.size ?? 0) > HEAVY)
			finding(
				"N7",
				r,
				"",
				`${r.method} ${r.url} from ${who(r)} transferred ${kb(r.size ?? 0)}.`,
				{ bytes: r.size },
			);
	};

	return {
		observe(r: TracedRequest, phase: "start" | "end" | "size") {
			if (phase === "start") {
				// Requests fired by an effect body and still running, for N5.
				if (r.run) inflight.add(r);
				// ponytail: requests that never settle would pile up; keep the newest 200.
				if (inflight.size > 200)
					inflight.delete(inflight.values().next().value as TracedRequest);
				onStart(r);
			} else if (phase === "end") {
				inflight.delete(r);
				onEnd(r);
			} else onSize(r);
		},
		/** N5: an effect slot ran again while a request from its previous run is still in flight. */
		effectRan(run: EffectRun) {
			if (!inflight.size) return;
			const key = effectKey(run);
			for (const r of inflight) {
				if (r.end !== null || !r.run || r.run === run || raced.has(r)) continue;
				if (r.signal?.aborted || effectKey(r.run) !== key) continue;
				raced.add(r);
				finding(
					"N5",
					r,
					"",
					`${who(r)} re-ran while its ${r.method} ${r.url} was still in flight and did not abort it; the stale response can overwrite the new one.`,
					{ signal: !!r.signal },
				);
			}
		},
		unmounted(fiberId: number) {
			const t = performance.now();
			for (const r of recent)
				if (r.end === null && r.fiberId === fiberId && !unmountedAt.has(r))
					unmountedAt.set(r, t);
		},
	};
};
