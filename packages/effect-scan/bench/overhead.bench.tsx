import { performance as native } from "node:perf_hooks";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, test } from "vitest";
import { start, stop } from "../src/start";

// jsdom's performance.now is a JS shim over Node's; browsers have a native one. Use Node's.
Object.defineProperty(globalThis, "performance", {
	value: native,
	configurable: true,
});

const COMPONENTS = 1000;
const UPDATES = 20;
const ROUNDS = 12;
/** Budget scale for slow or noisy machines: EFFECT_SCAN_BUDGET_SCALE=1.5 */
const SCALE = Number(process.env.EFFECT_SCAN_BUDGET_SCALE ?? 1);

const median = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.floor(s.length / 2)] as number;
};

/** One component per row; its first effect fires on every update, the second only on mount. */
function Row({ tick, id, bare }: { tick: number; id: number; bare: boolean }) {
	const [n, setN] = useState(0);
	useEffect(() => {
		if (tick < 0) setN(id);
	}, [tick, id]);
	useEffect(() => {
		const t = setTimeout(() => {}, 0);
		return () => clearTimeout(t);
	}, []);
	if (bare) return <span>{tick + n}</span>;
	return (
		<li className="row">
			<span>{`item ${id}`}</span>
			<b>{tick + n}</b>
			<button type="button">x</button>
		</li>
	);
}

function Tree({ tick, bare }: { tick: number; bare: boolean }) {
	return (
		<ul>
			{Array.from({ length: COMPONENTS }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: static list
				<Row key={i} id={i} tick={tick} bare={bare} />
			))}
		</ul>
	);
}

/** Median ratio of update time with / without effect-scan, rounds interleaved. */
const overhead = (bare: boolean, rounds = ROUNDS) => {
	(
		globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
	).IS_REACT_ACT_ENVIRONMENT = true;
	const root = createRoot(document.createElement("div"));
	let tick = 0;
	const update = () => {
		const t = performance.now();
		act(() => root.render(<Tree tick={++tick} bare={bare} />));
		return performance.now() - t;
	};
	const off: number[] = [];
	const on: number[] = [];
	const ratios: number[] = [];
	// Interleave so JIT warm-up, GC and machine noise hit both sides alike.
	for (let round = 0; round < rounds; round++) {
		const a: number[] = [];
		const b: number[] = [];
		for (let i = 0; i < UPDATES; i++) a.push(update());
		start();
		for (let i = 0; i < UPDATES; i++) b.push(update());
		stop();
		if (round < 2) continue; // warm-up
		off.push(...a);
		on.push(...b);
		ratios.push(median(b) / median(a));
	}
	act(() => root.unmount());
	return { base: median(off), scan: median(on), overhead: median(ratios) - 1 };
};

const check = (name: string, budget: number, bare: boolean) => {
	const { base, scan, overhead: o } = overhead(bare);
	console.log(
		`${name}: ${base.toFixed(2)}ms without, ${scan.toFixed(2)}ms with effect-scan, ${(o * 100).toFixed(1)}% overhead (budget ${budget * SCALE * 100}%)`,
	);
	expect(o).toBeLessThan(budget * SCALE);
};

// Warm the JIT on both code paths first, so the first test doesn't pay for it.
beforeAll(() => {
	overhead(false, 4);
	overhead(true, 4);
});

test("list: 1000 rows whose effect fires on every update, < 15% overhead", () => {
	check("list of 1000 rows", 0.15, false);
});

test("worst case: 1000 bare components whose effect fires on every update, < 25% overhead", () => {
	check("1000 bare components", 0.25, true);
});
