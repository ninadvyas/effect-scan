import { type Fiber, getFiberId } from "bippy";
import { createCleanupDetector } from "./cleanup";
import {
	getDepNames,
	isLibraryEffect,
	peekDepNames,
	peekEffectLocation,
} from "./dep-names";
import { type EffectRun, scanEffects } from "./effects";
import { fail } from "./guard";
import { createLoopDetector, effectKey } from "./loops";
import { createNetworkTracer } from "./network";
import { RULES, type RuleId, type Severity } from "./rule-info";
import { createDepRules } from "./rules";

export { RULES, type RuleId, type Severity } from "./rule-info";

export interface Finding {
	/** Stable id: rule + effect slot (or request key). */
	id: string;
	rule: RuleId;
	name: string;
	severity: Severity;
	component: string;
	/** Effect position in the component, when the finding is about an effect. */
	effect?: number;
	message: string;
	evidence: Record<string, unknown>;
	fix: string;
	count: number;
	firstAt: number;
	lastAt: number;
}

export interface EffectEvent {
	type: "effect";
	at: number;
	component: string;
	fiberId: number;
	index: number;
	kind: EffectRun["kind"];
	reason: EffectRun["reason"];
	/** Names (or `dep #n`) of the dependencies that changed. */
	changed: string[];
	duration: number | null;
	setState: boolean;
	/** Original `file:line:column` of the effect call, once resolved. */
	source?: string;
}

/** One effect of a component type, aggregated over all its runs. */
export interface EffectSlot {
	component: string;
	index: number;
	kind: EffectEvent["kind"];
	runs: number;
	/** Total time in the effect body, ms (passive effects only). */
	totalMs: number;
	last: EffectEvent;
}
export interface RequestEvent {
	type: "request";
	at: number;
	id: number;
	method: string;
	url: string;
	status: number | null;
	error?: string;
	duration: number | null;
	size: number | null;
	component: string | null;
	fiberId: number | null;
	/** How the request was attributed: inside an effect body, during a user event, a data library query, or from the stack. */
	via: "effect" | "event" | "query" | "stack" | null;
	effect: number | null;
	/** User event behind the request (`click`, `submit`, ...), when `via` is "event". */
	event?: string;
	/** First app frame of the call stack, `file:line`. */
	initiator?: string;
	/** Data library on the stack: axios, ky, swr, @tanstack/... */
	library?: string;
	/** Query / SWR key that made the request (needs an adapter). */
	query?: string;
	/** Why the library fetched: mount, focus, reconnect, invalidate, interval, refetch, ... */
	cause?: string;
}
export type ScanEvent = EffectEvent | RequestEvent;

export interface Report {
	version: 1;
	url: string | null;
	at: string;
	summary: Record<Severity, number> & { effects: number; requests: number };
	findings: Finding[];
	events: ScanEvent[];
}

export interface FindingInput {
	rule: RuleId;
	/** Dedupe key; defaults to rule + component. */
	key?: string;
	component: string;
	effect?: number;
	/** The component's fiber, so effect findings from library hooks can be dropped. Not stored. */
	fiber?: Fiber;
	message: string;
	evidence?: Record<string, unknown>;
}

const now = () => performance.now();

/** Ring buffer of events + findings deduped by id. */
export const createStore = (bufferSize = 2000) => {
	const events: ScanEvent[] = [];
	const findings = new Map<string, Finding>();
	const slots = new Map<string, EffectSlot>();
	const listeners = new Set<() => void>();
	let effects = 0;
	let requests = 0;
	let queued = false;
	let paused = false;
	const notify = () => {
		if (queued) return;
		queued = true;
		queueMicrotask(() => {
			queued = false;
			for (const l of listeners) {
				try {
					l();
				} catch (e) {
					fail(e);
				}
			}
		});
	};
	const store = {
		push(event: ScanEvent) {
			if (paused) return;
			if (event.type === "effect") {
				effects++;
				const key = `${event.component}#${event.index}`;
				const slot = slots.get(key);
				const ms = event.duration ?? 0;
				if (slot) {
					slot.runs++;
					slot.totalMs += ms;
					slot.last = event;
				} else
					slots.set(key, {
						component: event.component,
						index: event.index,
						kind: event.kind,
						runs: 1,
						totalMs: ms,
						last: event,
					});
			} else requests++;
			events.push(event);
			// Trim in batches: splicing on every push is O(buffer) per event.
			if (events.length >= bufferSize * 2)
				events.splice(0, events.length - bufferSize);
			notify();
		},
		/** Tell subscribers an event changed in place (a request finished, names resolved). */
		touch() {
			notify();
		},
		/** Paused stores drop new events and findings. */
		addFinding(input: FindingInput): Finding | null {
			if (paused) return null;
			const rule = RULES[input.rule];
			const id = `${input.rule}:${input.key ?? input.component}`;
			const t = now();
			const prev = findings.get(id);
			if (prev) {
				prev.count++;
				prev.lastAt = t;
				prev.message = input.message;
				if (input.evidence) prev.evidence = input.evidence;
			} else {
				findings.set(id, {
					id,
					rule: input.rule,
					name: rule.name,
					severity: rule.severity,
					component: input.component,
					effect: input.effect,
					message: input.message,
					evidence: input.evidence ?? {},
					fix: rule.fix,
					count: 1,
					firstAt: t,
					lastAt: t,
				});
			}
			notify();
			return findings.get(id) as Finding;
		},
		getFindings: () => [...findings.values()],
		getEvents: () => events.slice(-bufferSize),
		getSlots: () => [...slots.values()],
		getReport(): Report {
			const list = store.getFindings();
			const by = (s: Severity) => list.filter((f) => f.severity === s).length;
			return {
				version: 1,
				url: typeof location !== "undefined" ? location.href : null,
				at: new Date().toISOString(),
				summary: {
					error: by("error"),
					warning: by("warning"),
					info: by("info"),
					effects,
					requests,
				},
				findings: list,
				events: store.getEvents(),
			};
		},
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		isPaused: () => paused,
		setPaused(value: boolean) {
			paused = value;
			notify();
		},
		clear() {
			events.length = 0;
			findings.clear();
			slots.clear();
			effects = 0;
			requests = 0;
			notify();
		},
	};
	return store;
};
export type Store = ReturnType<typeof createStore>;

const names = async (fiber: Fiber, index: number) => {
	try {
		return (await getDepNames(fiber))[index] ?? null;
	} catch {
		return null;
	}
};
const depName = (list: string[] | null, i: number) =>
	list?.[i] ?? `dep #${i + 1}`;
const where = (run: EffectRun) =>
	`${run.kind === "layout" ? "useLayoutEffect" : "useEffect"} #${run.index + 1} in ${run.component}`;

export interface EngineOptions {
	/** Stop effects caught in a loop (E3). Default true. */
	breaker?: boolean;
	/** Log new findings to the console. Default false. */
	log?: boolean;
	/** An effect body slower than this is E7, ms. Default 16. */
	slowMs?: number;
	/** Trace fetch / XHR requests. Default true. */
	network?: boolean;
	bufferSize?: number;
	store?: Store;
	/** Called after each effect body runs, with the component's fiber. */
	onEffect?: (event: EffectEvent, fiber: Fiber) => void;
}

/** Runs every effect rule and feeds the store. */
export const createEngine = ({
	breaker = true,
	log = false,
	slowMs = 16,
	network = true,
	bufferSize,
	store = createStore(bufferSize),
	onEffect,
}: EngineOptions = {}) => {
	const add = (input: FindingInput) => {
		// An effect inside a library hook (radix, react-router, TanStack...) is not the app's to fix.
		if (
			input.rule[0] === "E" &&
			input.fiber &&
			input.effect !== undefined &&
			isLibraryEffect(input.fiber, input.effect)
		)
			return;
		const finding = store.addFinding(input);
		if (log && finding?.count === 1)
			console.warn(
				`[effect-scan] ${finding.rule} ${finding.name}: ${finding.message}\n  fix: ${finding.fix}`,
			);
	};
	const slot = (run: EffectRun) => ({
		key: `${run.component}#${run.index}`,
		component: run.component,
		effect: run.index,
		fiber: run.fiber,
	});
	const loops = createLoopDetector({
		breaker,
		onLoop: ({ run, count, spanMs }) =>
			add({
				rule: "E3",
				...slot(run),
				message: `${where(run)} ran ${count}× in ${Math.round(spanMs)}ms, setting state each time${breaker ? " (stopped by effect-scan)" : ""}.`,
				evidence: { count, spanMs: Math.round(spanMs), stopped: breaker },
			}),
	});
	const deps = createDepRules({
		onFinding: (f) => {
			if (f.rule === "E1")
				add({
					rule: "E1",
					...slot(f.run),
					message: `${where(f.run)} has no dependency array and ran on every render (${f.runs}×).`,
					evidence: { runs: f.runs },
				});
			else
				names(f.run.fiber, f.run.index)
					.then((list) => {
						const parts = f.deps.map((d) => {
							const n = depName(list, d.index);
							return d.prop && d.createdIn
								? `\`${n}\` (prop \`${d.prop}\`, a new ${d.kind} from ${d.createdIn} each render)`
								: `\`${n}\` (a new ${d.kind} each render)`;
						});
						add({
							rule: "E2",
							...slot(f.run),
							message: `${where(f.run)} re-ran ${f.runs}× because ${parts.join(", ")} has the same content but a new identity.`,
							evidence: {
								runs: f.runs,
								deps: f.deps.map((d) => ({
									...d,
									name: depName(list, d.index),
								})),
							},
						});
					})
					.catch(fail);
		},
	});
	const cleanup = createCleanupDetector({
		onMissingCleanup: ({ run, registrations }) =>
			add({
				rule: "E5",
				...slot(run),
				message: `${where(run)} added ${registrations.map((r) => r.detail).join(", ")} and returned no cleanup.`,
				evidence: { registrations },
			}),
	});
	const net = network ? createNetworkTracer({ store, add }) : null;
	const setStateRuns = new Map<string, number>();

	const stop = scanEffects({
		onRun: (run) => {
			deps.observeRun(run);
		},
		onExecute: (exec) => {
			const { run } = exec;
			loops.observe(exec);
			cleanup.observe(exec);
			if (run.kind === "passive") net?.effectRan(run);
			// Names are read once per component type; after that this is a sync lookup.
			const list = peekDepNames(run.fiber);
			const known = list ? (list[run.index] ?? null) : undefined;
			const event: EffectEvent = {
				type: "effect",
				at: exec.end ?? now(),
				component: run.component,
				fiberId: getFiberId(run.fiber),
				index: run.index,
				kind: run.kind,
				reason: run.reason,
				changed: run.changed.map((i) => depName(known ?? null, i)),
				duration: exec.duration,
				setState: exec.setState,
			};
			event.source = peekEffectLocation(run.fiber, run.index);
			store.push(event);
			try {
				onEffect?.(event, run.fiber);
			} catch (e) {
				fail(e);
			}
			if (run.changed.length && known === undefined)
				names(run.fiber, run.index)
					.then((list) => {
						if (!list) return;
						event.changed = run.changed.map((i) => depName(list, i));
						event.source = peekEffectLocation(run.fiber, run.index);
						store.touch();
					})
					.catch(fail);
			if (exec.duration !== null && exec.duration > slowMs)
				add({
					rule: "E7",
					...slot(run),
					message: `${where(run)} took ${exec.duration.toFixed(1)}ms.`,
					evidence: { ms: Math.round(exec.duration * 10) / 10 },
				});
			if (exec.setState && run.kind === "layout")
				add({
					rule: "E8",
					...slot(run),
					message: `${where(run)} set state, forcing a sync re-render before paint.`,
				});
			if (run.kind === "passive" && run.reason !== "mount") {
				let n = 0;
				if (exec.setState) {
					const key = effectKey(run);
					n = (setStateRuns.get(key) ?? 0) + 1;
					setStateRuns.set(key, n);
				} else if (setStateRuns.size) setStateRuns.delete(effectKey(run));
				if (n >= 3)
					add({
						rule: "E4",
						...slot(run),
						message: `${where(run)} set state on each of its last ${n} runs, adding an extra render every time.`,
						evidence: { runs: n },
					});
			}
		},
		shouldRun: loops.shouldRun,
	});
	return {
		store,
		resetLoops: loops.reset,
		setBreaker: loops.setBreaker,
		stop() {
			stop?.();
			cleanup.stop();
			net?.stop();
		},
	};
};
export type Engine = ReturnType<typeof createEngine>;

export { findingMarkdown, toMarkdown } from "./markdown";
