import {
	type Fiber,
	getDisplayName,
	instrument,
	isCompositeFiber,
	traverseRenderedFibers,
} from "bippy";

// Hook effect tags from React (ReactHookEffectTags). Same values in React 18 and 19.
const HAS_EFFECT = 0b0001;
const INSERTION = 0b0010;
const LAYOUT = 0b0100;
const PASSIVE = 0b1000;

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
	deps: readonly unknown[] | null;
	next: ReactEffect;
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

/** Effects that will run because of this commit's render of `fiber`. */
export const getEffectRuns = (fiber: Fiber, isMount: boolean): EffectRun[] => {
	const prevEffects = isMount ? [] : getEffects(fiber.alternate);
	const runs: EffectRun[] = [];
	getEffects(fiber).forEach((effect, index) => {
		const kind = kindOf(effect.tag);
		if (!kind || kind === "insertion" || !(effect.tag & HAS_EFFECT)) return;
		const prevDeps = prevEffects[index]?.deps ?? null;
		const reason: RunReason = isMount
			? "mount"
			: effect.deps === null
				? "no-deps"
				: "deps-changed";
		runs.push({
			fiber,
			component: getDisplayName(fiber.type) ?? "Anonymous",
			index,
			kind,
			reason,
			changed:
				reason === "deps-changed" ? changedDeps(prevDeps, effect.deps) : [],
			prevDeps,
			nextDeps: effect.deps,
		});
	});
	return runs;
};

/** Calls `onRun` for every effect React is about to run. Returns a stop function. */
export const scanEffects = (onRun: (run: EffectRun) => void) =>
	instrument({
		onCommitFiberRoot(_rendererID, root) {
			traverseRenderedFibers(root, (fiber, phase) => {
				if (phase === "unmount" || !isCompositeFiber(fiber)) return;
				for (const run of getEffectRuns(fiber, phase === "mount")) onRun(run);
			});
		},
	});
