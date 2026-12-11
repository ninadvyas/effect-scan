import {
	createLoopDetector,
	type EffectRun,
	getDepNames,
	scanEffects,
} from "effect-scan";

export interface DepChange {
	name: string;
	prev: string;
	next: string;
	sameContent: boolean;
}
export type LogEntry =
	| {
			id: number;
			type: "run";
			component: string;
			index: number;
			reason: EffectRun["reason"];
			changes: DepChange[];
	  }
	| {
			id: number;
			type: "loop";
			component: string;
			index: number;
			count: number;
			spanMs: number;
			stopped: boolean;
	  };

type Sub = {
	components: Set<string>;
	runs: boolean;
	listener: (e: LogEntry) => void;
};
const subs = new Set<Sub>();
let nextId = 0;
let breakerOn = true;
export const setBreaker = (on: boolean) => {
	breakerOn = on;
};

const show = (v: unknown) => {
	if (typeof v === "function") return "ƒ()";
	let s: string;
	try {
		s = JSON.stringify(v) ?? String(v);
	} catch {
		s = String(v);
	}
	return s.length > 32 ? `${s.slice(0, 31)}…` : s;
};
const same = (a: unknown, b: unknown) => {
	try {
		return JSON.stringify(a) === JSON.stringify(b);
	} catch {
		return false;
	}
};
const emit = (component: string, entry: LogEntry, isRun: boolean) => {
	for (const sub of subs)
		if (sub.components.has(component) && (!isRun || sub.runs))
			sub.listener(entry);
};

const detector = createLoopDetector({
	breaker: true,
	onLoop: ({ run, count, spanMs }) =>
		emit(
			run.component,
			{
				id: nextId++,
				type: "loop",
				component: run.component,
				index: run.index,
				count,
				spanMs,
				stopped: breakerOn,
			},
			false,
		),
});

let started = false;
const start = () => {
	if (started) return;
	started = true;
	scanEffects({
		onRun: (run) => {
			if (![...subs].some((s) => s.runs && s.components.has(run.component)))
				return;
			const { component, index, reason, changed, prevDeps, nextDeps } = run;
			getDepNames(run.fiber)
				.catch(() => [])
				.then((all) => {
					const names = all[index] ?? null;
					const changes = changed.map((i) => ({
						name: names?.[i] ?? `dep #${i + 1}`,
						prev: show(prevDeps?.[i]),
						next: show(nextDeps?.[i]),
						sameContent: same(prevDeps?.[i], nextDeps?.[i]),
					}));
					emit(
						component,
						{ id: nextId++, type: "run", component, index, reason, changes },
						true,
					);
				});
		},
		onExecute: detector.observe,
		shouldRun: (run) => !breakerOn || detector.shouldRun(run),
	});
};

/** Live effect-scan events for the named demo components. */
export const subscribe = (
	components: string[],
	listener: (e: LogEntry) => void,
	runs = true,
) => {
	start();
	const sub: Sub = { components: new Set(components), runs, listener };
	subs.add(sub);
	return () => {
		subs.delete(sub);
	};
};

export const resetLoops = () => detector.reset();
