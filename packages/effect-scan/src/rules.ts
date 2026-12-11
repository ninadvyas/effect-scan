import { type Fiber, getDisplayName, isCompositeFiber } from "bippy";
import type { EffectExecution, EffectRun } from "./effects";
import { effectKey } from "./loops";

/** Structural equality: same content, ignoring identity. Depth-limited and cycle-safe. */
export const isSameContent = (
	a: unknown,
	b: unknown,
	depth = 6,
	seen = new WeakMap<object, unknown>(),
): boolean => {
	if (Object.is(a, b)) return true;
	if (typeof a === "function" && typeof b === "function")
		return a.toString() === b.toString();
	if (typeof a !== "object" || typeof b !== "object" || !a || !b || depth === 0)
		return false;
	if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
	if (seen.get(a) === b) return true;
	seen.set(a, b);
	if (a instanceof Date) return a.getTime() === (b as Date).getTime();
	if (a instanceof Map || a instanceof Set) {
		const x = [...a.entries()];
		const y = [...(b as Map<unknown, unknown>).entries()];
		return (
			x.length === y.length &&
			x.every((v, i) => isSameContent(v, y[i], depth - 1, seen))
		);
	}
	const ka = Object.keys(a);
	const kb = Object.keys(b);
	if (ka.length !== kb.length) return false;
	return ka.every(
		(k) =>
			Object.hasOwn(b, k) &&
			isSameContent((a as never)[k], (b as never)[k], depth - 1, seen),
	);
};

const parentComponent = (fiber: Fiber): Fiber | null => {
	const owner = (fiber as { _debugOwner?: Fiber | null })._debugOwner;
	if (owner && isCompositeFiber(owner)) return owner;
	let f = fiber.return;
	while (f && !isCompositeFiber(f)) f = f.return;
	return f;
};

export interface UnstableDep {
	index: number;
	/** `object`, `array` or `function` */
	kind: string;
	/** Set when the value came in as a prop: which prop, and the component that rendered it. */
	prop?: string;
	createdIn?: string;
}

export type DepFinding =
	| { rule: "E1"; run: EffectRun; runs: number }
	| { rule: "E2"; run: EffectRun; runs: number; deps: UnstableDep[] }
	| { rule: "E6"; run: EffectRun };

export interface DepRuleOptions {
	/** Runs before E1 / E2 report. Default 3. */
	minRuns?: number;
	onFinding?: (finding: DepFinding) => void;
}

/**
 * E1 runs-every-render (no dependency array), E2 unstable dependency (same content,
 * new identity, traced to the parent that passes it), E6 StrictMode double run on mount.
 * Each is reported once per effect slot.
 */
export const createDepRules = ({
	minRuns = 3,
	onFinding,
}: DepRuleOptions = {}) => {
	const counts = new Map<string, number>();
	// Number of E2 keys in `counts`.
	let streaks = 0;
	const reported = new Set<string>();
	const execsPerRun = new WeakMap<EffectRun, number>();
	const report = (key: string, finding: DepFinding) => {
		if (reported.has(key)) return;
		reported.add(key);
		onFinding?.(finding);
	};
	const bump = (key: string) => {
		const n = (counts.get(key) ?? 0) + 1;
		counts.set(key, n);
		return n;
	};
	return {
		observeRun(run: EffectRun) {
			if (run.reason === "no-deps") {
				const key = effectKey(run);
				const n = bump(`E1:${key}`);
				if (n >= minRuns) report(`E1:${key}`, { rule: "E1", run, runs: n });
				return;
			}
			if (run.reason !== "deps-changed") return;
			const unstable: UnstableDep[] = [];
			for (const i of run.changed) {
				const prev = run.prevDeps?.[i];
				const next = run.nextDeps?.[i];
				if (!(typeof next === "object" && next) && typeof next !== "function")
					continue;
				if (!isSameContent(prev, next)) continue;
				const dep: UnstableDep = {
					index: i,
					kind: Array.isArray(next) ? "array" : typeof next,
				};
				const props = (run.fiber.memoizedProps ?? {}) as Record<
					string,
					unknown
				>;
				const prop = Object.keys(props).find((k) => props[k] === next);
				if (prop) {
					const parent = parentComponent(run.fiber);
					dep.prop = prop;
					dep.createdIn = parent
						? (getDisplayName(parent.type) ?? "Anonymous")
						: undefined;
				}
				unstable.push(dep);
			}
			if (!unstable.length) {
				// Hot path: most changed deps are primitives; only touch the map when a streak exists.
				if (streaks) streaks -= +counts.delete(`E2:${effectKey(run)}`);
				return;
			}
			const key = effectKey(run);
			if (!counts.has(`E2:${key}`)) streaks++;
			const n = bump(`E2:${key}`);
			if (n >= minRuns)
				report(`E2:${key}`, { rule: "E2", run, runs: n, deps: unstable });
		},
		observeExecution(exec: EffectExecution) {
			if (exec.run.reason !== "mount" || exec.run.kind !== "passive") return;
			const n = (execsPerRun.get(exec.run) ?? 0) + 1;
			execsPerRun.set(exec.run, n);
			if (n === 2)
				report(`E6:${effectKey(exec.run)}`, { rule: "E6", run: exec.run });
		},
	};
};
