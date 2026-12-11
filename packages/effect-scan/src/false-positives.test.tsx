// False positives found by running effect-scan on real apps (docs/real-app-check.md).
import {
	act,
	createRef,
	forwardRef,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useState,
	useSyncExternalStore,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { useLatestRef } from "./fixtures/node_modules_fake-ui_index";
import { createEngine, type EffectEvent, type Engine } from "./store";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let engine: Engine | null = null;
let root: Root | null = null;
afterEach(() => {
	act(() => root?.unmount());
	root = null;
	engine?.stop();
	engine = null;
});
const render = (node: React.ReactNode) =>
	act(() => {
		root ??= createRoot(document.createElement("div"));
		root.render(node);
	});
const settle = () => new Promise((r) => setTimeout(r, 0));

const value = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
	listeners.add(l);
	return () => listeners.delete(l);
};

const Handle = forwardRef<{ n: number }, { n: number }>(function Handle(
	{ n },
	ref,
) {
	// Inline getSnapshot: a new function every render, so React re-runs its internal store effect.
	const v = useSyncExternalStore(subscribe, () => value);
	useImperativeHandle(ref, () => ({ n }));
	useEffect(() => {}, [n]);
	return <i>{v + n}</i>;
});

test("React's own useSyncExternalStore / useImperativeHandle effects are not reported or counted", async () => {
	engine = createEngine({ network: false });
	const ref = createRef<{ n: number }>();
	for (let n = 0; n < 5; n++) render(<Handle ref={ref} n={n} />);
	await settle();
	const runs = engine.store
		.getEvents()
		.filter((e): e is EffectEvent => e.type === "effect");
	// Only the component's own useEffect, numbered #1.
	expect(new Set(runs.map((e) => `${e.kind}#${e.index + 1}`))).toEqual(
		new Set(["passive#1"]),
	);
	expect(engine.store.getFindings()).toEqual([]);
});

function UsesLibrary({ n }: { n: number }) {
	useLatestRef(n);
	return <b>{n}</b>;
}
function OwnNoDeps({ n }: { n: number }) {
	useEffect(() => {
		document.title = String(n);
	});
	return <b>{n}</b>;
}

test("findings about effects inside library hooks are dropped, the app's own are kept", async () => {
	engine = createEngine({ network: false });
	for (let n = 0; n < 5; n++)
		render(
			<>
				<UsesLibrary n={n} />
				<OwnNoDeps n={n} />
			</>,
		);
	await settle();
	expect(engine.store.getFindings().map((f) => [f.rule, f.component])).toEqual([
		["E1", "OwnNoDeps"],
	]);
});

// A browser AbortSignal: an EventTarget tagged "AbortSignal". (In this test environment the real
// one comes from Node and skips the patched EventTarget, so it can't show the bug.)
class Signal extends EventTarget {
	get [Symbol.toStringTag]() {
		return "AbortSignal";
	}
}

function Redirects({ n }: { n: number }) {
	useEffect(() => {
		// What a router's navigate() does inside: listen on its own request's signal.
		new Signal().addEventListener("abort", () => {});
	}, [n]);
	return null;
}

test("an abort listener on a short-lived AbortSignal is not a missing cleanup", async () => {
	engine = createEngine({ network: false });
	render(<Redirects n={1} />);
	render(<Redirects n={2} />);
	await settle();
	expect(engine.store.getFindings()).toEqual([]);
});

function Measures({ n }: { n: number }) {
	const [w, setW] = useState(0);
	useLayoutEffect(() => {
		setW(n * 10);
	}, [n]);
	return <Child w={w} />;
}
function Child({ w }: { w: number }) {
	useLayoutEffect(() => {}, [w]);
	return <i>{w}</i>;
}

test("E8 goes to the layout effect that set state, not to children re-rendered by it", async () => {
	engine = createEngine({ network: false });
	render(<Measures n={1} />);
	render(<Measures n={2} />);
	await settle();
	expect(engine.store.getFindings().map((f) => [f.rule, f.component])).toEqual([
		["E8", "Measures"],
	]);
});
