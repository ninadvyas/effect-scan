// Components below are written the way the React Compiler emits them: one `c(n)` memo cache
// (useMemoCache) per component, effects and deps read from cache slots.
import { readFile } from "node:fs/promises";
import { type Fiber, getFiber, isCompositeFiber, traverseFiber } from "bippy";
import { act, type ReactNode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { getDepNames } from "./dep-names";
import { createEngine, type EffectEvent, type Engine } from "./store";

// React 18 has no `react/compiler-runtime` (apps there use the react-compiler-runtime polyfill).
const id = "react/compiler-runtime"; // not a literal, so the bundler doesn't resolve it up front
const runtime = await import(/* @vite-ignore */ id).catch(() => null);
const c = (runtime as { c?: (size: number) => unknown[] } | null)?.c;
const SENTINEL = Symbol.for("react.memo_cache_sentinel");

let engine: Engine | null = null;
let root: Root | null = null;
afterEach(() => {
	act(() => root?.unmount());
	root = null;
	engine?.stop();
	engine = null;
});

const loads: number[] = [];

/** `useEffect(() => load(userId), [userId])`, compiled. */
function Profile(props: { userId: number; label: string }) {
	const $ = (c as (n: number) => unknown[])(5);
	const { userId, label } = props;
	let t0: () => void;
	let t1: unknown[];
	if ($[0] !== userId) {
		t0 = () => {
			loads.push(userId);
		};
		t1 = [userId];
		$[0] = userId;
		$[1] = t0;
		$[2] = t1;
	} else {
		t0 = $[1] as () => void;
		t1 = $[2] as unknown[];
	}
	useEffect(t0, t1);
	let t2: ReactNode;
	if ($[3] !== label) {
		t2 = <p>{label}</p>;
		$[3] = label;
		$[4] = t2;
	} else t2 = $[4] as ReactNode;
	return t2;
}

/** `useEffect(() => ..., [filters])` where `filters` is an object prop. */
function List(props: { filters: { sort: string }; tick: number }) {
	const $ = (c as (n: number) => unknown[])(4);
	const { filters, tick } = props;
	let t0: () => void;
	let t1: unknown[];
	if ($[0] !== filters) {
		t0 = () => {};
		t1 = [filters];
		$[0] = filters;
		$[1] = t0;
		$[2] = t1;
	} else {
		t0 = $[1] as () => void;
		t1 = $[2] as unknown[];
	}
	useEffect(t0, t1);
	if ($[3] === SENTINEL || $[3] !== tick) $[3] = tick;
	return <i>{tick}</i>;
}

/** `const filters = { sort }` memoized by the compiler, so it keeps its identity. */
function CompiledParent(props: { sort: string; tick: number }) {
	const $ = (c as (n: number) => unknown[])(2);
	const { sort, tick } = props;
	let filters: { sort: string };
	if ($[0] !== sort) {
		filters = { sort };
		$[0] = sort;
		$[1] = filters;
	} else filters = $[1] as { sort: string };
	return <List filters={filters} tick={tick} />;
}

/** The same parent without the compiler: a new `filters` object every render. */
function PlainParent({ sort, tick }: { sort: string; tick: number }) {
	return <List filters={{ sort }} tick={tick} />;
}

const effects = () =>
	engine?.store
		.getEvents()
		.filter((e): e is EffectEvent => e.type === "effect") ?? [];
const render = (node: ReactNode) =>
	act(() => {
		root ??= createRoot(document.createElement("div"));
		root.render(node);
	});

// E2 is reported after dependency names resolve (async).
const settle = () => new Promise((r) => setTimeout(r, 0));

test.skipIf(!c)(
	"detects compiled effects only when their memoized deps change",
	async () => {
		engine = createEngine({ network: false });
		loads.length = 0;
		render(<Profile userId={1} label="a" />);
		render(<Profile userId={1} label="b" />);
		render(<Profile userId={1} label="c" />);
		render(<Profile userId={2} label="c" />);
		await settle();
		expect(loads).toEqual([1, 2]);
		expect(
			effects().map((e) => [e.component, e.reason, e.changed.join(",")]),
		).toEqual([
			["Profile", "mount", ""],
			["Profile", "deps-changed", "dep #1"],
		]);
		expect(engine.store.getFindings()).toEqual([]);
	},
);

test.skipIf(!c)(
	"no E2 for an object the compiler memoized; E2 without the compiler",
	async () => {
		engine = createEngine({ network: false });
		for (let tick = 0; tick < 6; tick++)
			render(<CompiledParent sort="name" tick={tick} />);
		expect(effects()).toHaveLength(1);
		render(<CompiledParent sort="date" tick={6} />);
		expect(effects().map((e) => e.reason)).toEqual(["mount", "deps-changed"]);
		await settle();
		expect(engine.store.getFindings()).toEqual([]);

		act(() => root?.unmount());
		root = null;
		for (let tick = 0; tick < 6; tick++)
			render(<PlainParent sort="name" tick={tick} />);
		await settle();
		expect(engine.store.getFindings().map((f) => f.rule)).toEqual(["E2"]);
	},
);

test.skipIf(!c)(
	"dependency names fall back to positions for compiled call sites",
	async () => {
		const host = document.createElement("div");
		const r = createRoot(host);
		act(() => r.render(<Profile userId={1} label="a" />));
		const profile = traverseFiber(
			getFiber(host.firstChild as Element),
			(f) => isCompositeFiber(f),
			true,
		) as Fiber;
		// `useEffect(t0, t1)`: no array literal to read, so no names (the UI shows `dep #1`).
		await expect(
			getDepNames(profile, (file) => readFile(file, "utf8")),
		).resolves.toEqual([null]);
		act(() => r.unmount());
	},
);
