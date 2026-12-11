import { getFiberId } from "bippy";
import type { EffectExecution, EffectRun } from "./effects";

export interface EffectLoop {
	run: EffectRun;
	/** Back-to-back runs that each set state. */
	count: number;
	/** Time from first to last of those runs, ms. */
	spanMs: number;
}

export interface LoopOptions {
	/** Runs in a row that each set state before it counts as a loop. Default 10. */
	threshold?: number;
	/** The runs must happen within this window, ms. Default 1000. */
	windowMs?: number;
	/** Stop running a looping effect's body (dev only, opt-in). Default false. */
	breaker?: boolean;
	onLoop?: (loop: EffectLoop) => void;
}

/** Key for one effect slot of one component instance, stable across renders. */
// Memoized on the run (a symbol key, so it stays out of logs and JSON).
const KEY = Symbol("effectKey");
export const effectKey = (run: EffectRun) => {
	const r = run as EffectRun & { [KEY]?: string };
	r[KEY] ??= `${getFiberId(run.fiber)}:${run.index}`;
	return r[KEY];
};

/**
 * E3: an effect that keeps setting state, re-rendering, and running again.
 * Feed it executions; it reports each loop once and can stop the loop.
 */
export const createLoopDetector = ({
	threshold = 10,
	windowMs = 1000,
	breaker: breakerOn = false,
	onLoop,
}: LoopOptions = {}) => {
	let breaker = breakerOn;
	const streaks = new Map<string, number[]>();
	const tripped = new Set<string>();
	return {
		observe(exec: EffectExecution) {
			if (!exec.setState) {
				if (streaks.size) streaks.delete(effectKey(exec.run));
				return;
			}
			const key = effectKey(exec.run);
			const now = performance.now();
			const times = (streaks.get(key) ?? []).filter((t) => now - t <= windowMs);
			times.push(now);
			streaks.set(key, times);
			if (times.length >= threshold && !tripped.has(key)) {
				tripped.add(key);
				onLoop?.({
					run: exec.run,
					count: times.length,
					spanMs: now - (times[0] as number),
				});
			}
		},
		/** For `scanEffects({ shouldRun })`: false once the breaker stopped this effect. */
		shouldRun: (run: EffectRun) =>
			!(breaker && tripped.size && tripped.has(effectKey(run))),
		/** Turn the breaker on or off while running. */
		setBreaker(on: boolean) {
			breaker = on;
		},
		/** Let a stopped effect run again. */
		reset(run?: EffectRun) {
			if (!run) {
				tripped.clear();
				streaks.clear();
				return;
			}
			tripped.delete(effectKey(run));
			streaks.delete(effectKey(run));
		},
	};
};
