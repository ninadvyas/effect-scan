import type { TracedRequest } from "./network";
import type { FindingInput } from "./store";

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

/** Network rules over the live request stream. Feed it every request phase. */
export const createNetworkRules = (add: (f: FindingInput) => void) => {
	let recent: TracedRequest[] = [];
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

		// N1: same method + url + body, in flight together or within 1s.
		if (r.bodyHash !== null) {
			const same = recent.filter(
				(o) =>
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

	return (r: TracedRequest, phase: "start" | "end" | "size") => {
		if (phase === "start") onStart(r);
		else if (phase === "end") onEnd(r);
		else onSize(r);
	};
};
