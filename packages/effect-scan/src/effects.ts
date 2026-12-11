import {
	type Fiber,
	getDisplayName,
	instrument,
	isCompositeFiber,
	traverseRenderedFibers,
} from "bippy";
import { fail } from "./guard";

// Hook effect tags from React (ReactHookEffectTags). Same values in React 18 and 19.
const HAS_EFFECT = 0b0001;
const INSERTION = 0b0010;
const LAYOUT = 0b0100;
const PASSIVE = 0b1000;
// Fiber flags (ReactFiberFlags, same in 18 and 19): a fiber with a firing passive effect gets
// Passive, one with a firing layout effect gets Update; parents aggregate them in subtreeFlags.
const FIBER_UPDATE = 0b100;
const FIBER_PASSIVE = 0b100000000000;
const FIBER_EFFECTS = FIBER_UPDATE | FIBER_PASSIVE;

export type EffectKind = "passive" | "layout" | "insertion";
export type RunReason = "mount" | "no-deps" | "deps-changed";

export interface EffectRun {
	fiber: Fiber;
	component: string;
	/** Position among this component's effects, in call order. */
	index: number;
	kind: EffectKind;
	reason: RunReason;
	/** Dependency positions whose value changed (Object.is). Empty for mount / no-deps. */
	changed: number[];
	prevDeps: readonly unknown[] | null;
	nextDeps: readonly unknown[] | null;
}

interface ReactEffect {
	tag: number;
	create: () => unknown;
	deps: readonly unknown[] | null;
	next: ReactEffect;
}

export interface EffectExecution {
	run: EffectRun;
	/** Time spent in the effect body, ms. `null` for layout effects (they run before we can wrap them). */
	duration: number | null;
	/** The effect scheduled a state update (passive: cascading render; layout: sync re-render before paint). */
	setState: boolean;
	/** The effect returned a cleanup function. `null` when unknown (layout). */
	returnedCleanup: boolean | null;
	/** When the body finished (performance.now), for passive effects. */
	end?: number;
}

/** All effects a function component pushed in its last render, in call order. */
export const getEffects = (fiber: Fiber | null | undefined): ReactEffect[] => {
	const queue = fiber?.updateQueue as
		| { lastEffect?: ReactEffect | null }
		| null
		| undefined;
	const last = queue && "lastEffect" in queue ? queue.lastEffect : null;
	if (!last) return [];
	const effects: ReactEffect[] = [];
	let effect = last.next;
	do {
		effects.push(effect);
		effect = effect.next;
	} while (effect && effect !== last.next);
	return effects;
};

const kindOf = (tag: number): EffectKind | null => {
	if (tag & PASSIVE) return "passive";
	if (tag & LAYOUT) return "layout";
	if (tag & INSERTION) return "insertion";
	return null;
};

export const changedDeps = (
	prev: readonly unknown[] | null,
	next: readonly unknown[] | null,
) => {
	if (!prev || !next) return [];
	const changed: number[] = [];
	for (let i = 0; i < Math.max(prev.length, next.length); i++) {
		if (!Object.is(prev[i], next[i])) changed.push(i);
	}
	return changed;
};

const NONE = Object.freeze([]) as unknown as number[];

/** Effects that will run because of this commit's render of `fiber`. */
export const getEffectRuns = (fiber: Fiber, isMount: boolean): EffectRun[] => {
	const runs: EffectRun[] = [];
	pushRuns(fiber, isMount, runs, []);
	return runs;
};

/** Appends `fiber`'s effect runs to `runs` and their React effect objects to `out` (same order). */
const pushRuns = (
	fiber: Fiber,
	isMount: boolean,
	runs: EffectRun[],
	out: ReactEffect[],
) => {
	const effects = getEffects(fiber);
	let prevEffects: ReactEffect[] | null = null;
	let component: string | null = null;
	for (let index = 0; index < effects.length; index++) {
		const effect = effects[index] as ReactEffect;
		if (!(effect.tag & HAS_EFFECT)) continue;
		const kind = kindOf(effect.tag);
		if (!kind || kind === "insertion") continue;
		// Hot path: only look at the previous render once something fired.
		prevEffects ??= isMount ? [] : getEffects(fiber.alternate);
		component ??= getDisplayName(fiber.type) ?? "Anonymous";
		const prevDeps = prevEffects[index]?.deps ?? null;
		const reason: RunReason = isMount
			? "mount"
			: effect.deps === null
				? "no-deps"
				: "deps-changed";
		const run: EffectRun = {
			fiber,
			component,
			index,
			kind,
			reason,
			changed:
				reason === "deps-changed" ? changedDeps(prevDeps, effect.deps) : NONE,
			prevDeps,
			nextDeps: effect.deps,
		};
		runs.push(run);
		out.push(effect);
	}
};

/** Effect runs of this commit, visiting only subtrees React flagged as having firing effects. */
const collectRuns = (
	fiber: Fiber | null,
	runs: EffectRun[],
	out: ReactEffect[],
) => {
	for (let f = fiber; f; f = f.sibling) {
		if (f.flags & FIBER_EFFECTS && f.updateQueue && isCompositeFiber(f))
			pushRuns(f, f.alternate === null, runs, out);
		if (f.subtreeFlags & FIBER_EFFECTS) collectRuns(f.child, runs, out);
	}
};

let current: EffectRun | null = null;

/** The effect whose body is running right now, if any. Used to attribute side effects (requests, listeners). */
export const getCurrentEffect = () => current;

type Root = { pendingLanes?: number };

/** Wraps a passive effect's body so we can time it and see what it does. */
const trackPassive = (
	run: EffectRun,
	effect: ReactEffect,
	root: Root,
	onExecute: (e: EffectExecution) => void,
	shouldRun?: (run: EffectRun) => boolean,
) => {
	if (typeof effect.create !== "function") return;
	const create = effect.create;
	effect.create = () => {
		let skip = false;
		try {
			skip = !!shouldRun && !shouldRun(run);
		} catch (e) {
			fail(e);
		}
		if (skip) return undefined;
		const prev = current;
		// React clears a root's finished lanes after each commit, so new bits here = an update scheduled by this effect.
		const lanesBefore = root.pendingLanes ?? 0;
		current = run;
		const start = performance.now();
		let destroy: unknown;
		try {
			destroy = create();
		} finally {
			const end = performance.now();
			const duration = end - start;
			current = prev;
			const lanesAfter = root.pendingLanes ?? 0;
			try {
				onExecute({
					run,
					duration,
					setState: (lanesAfter & ~lanesBefore) !== 0,
					returnedCleanup: typeof destroy === "function",
					end,
				});
			} catch (e) {
				fail(e);
			}
		}
		return destroy;
	};
};

export interface ScanHandlers {
	onRun?: (run: EffectRun) => void;
	onExecute?: (execution: EffectExecution) => void;
	/** Return false to skip an effect's body this time (used by the loop breaker). */
	shouldRun?: (run: EffectRun) => boolean;
}

/** Reports every effect React is about to run, and what each one did. Returns a stop function. */
export const scanEffects = (
	handlers: ScanHandlers | ((run: EffectRun) => void),
) => {
	const { onRun, onExecute, shouldRun }: ScanHandlers =
		typeof handlers === "function" ? { onRun: handlers } : handlers;
	// Layout effects already ran when React tells us about the commit. A layout effect that
	// sets state forces another commit in the same task, so we watch for that instead.
	let layoutRuns: EffectRun[] | null = null;
	const flushLayout = (rerendered: Set<Fiber>) => {
		const runs = layoutRuns ?? [];
		layoutRuns = null;
		for (const run of runs) {
			const setState =
				rerendered.has(run.fiber) ||
				(!!run.fiber.alternate && rerendered.has(run.fiber.alternate));
			onExecute?.({ run, duration: null, setState, returnedCleanup: null });
		}
	};
	return instrument({
		onCommitFiberRoot(_rendererID, root) {
			try {
				const runs: EffectRun[] = [];
				const effects: ReactEffect[] = [];
				const top = (root as { current?: Fiber }).current;
				if (layoutRuns || typeof top?.subtreeFlags !== "number") {
					// Full walk: settles layout effects from the previous commit (needs every rendered fiber).
					const rendered = new Set<Fiber>();
					traverseRenderedFibers(root, (fiber, phase) => {
						if (phase === "unmount" || !isCompositeFiber(fiber)) return;
						rendered.add(fiber);
						if (fiber.updateQueue)
							pushRuns(fiber, phase === "mount", runs, effects);
					});
					if (layoutRuns) flushLayout(rendered);
				} else collectRuns(top.child, runs, effects);
				for (let i = 0; i < runs.length; i++) {
					const run = runs[i] as EffectRun;
					onRun?.(run);
					if (!onExecute) continue;
					if (run.kind === "passive")
						trackPassive(
							run,
							effects[i] as ReactEffect,
							root as Root,
							onExecute,
							shouldRun,
						);
					else {
						if (!layoutRuns) {
							layoutRuns = [];
							queueMicrotask(() => {
								try {
									flushLayout(new Set());
								} catch (e) {
									fail(e);
								}
							});
						}
						layoutRuns.push(run);
					}
				}
			} catch (e) {
				fail(e);
			}
		},
	});
};
