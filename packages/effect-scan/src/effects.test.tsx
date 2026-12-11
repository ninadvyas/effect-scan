// effects must load before react-dom so bippy's hook is in place.

import { act, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type EffectRun, scanEffects } from "./effects";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let runs: EffectRun[] = [];
let stop: () => void;
beforeEach(() => {
	runs = [];
	stop = scanEffects((run) => runs.push(run));
});
afterEach(() => stop());

const render = (node: React.ReactNode) => {
	const root = createRoot(document.createElement("div"));
	act(() => root.render(node));
	return root;
};
const summary = () =>
	runs.map(
		(r) =>
			`${r.component}#${r.index}:${r.kind}:${r.reason}:${r.changed.join(",")}`,
	);

function Profile({ id, name }: { id: number; name: string }) {
	useEffect(() => {}, [id, name]);
	useLayoutEffect(() => {}, []);
	useEffect(() => {});
	return null;
}

test("mount runs every effect with reason mount", () => {
	render(<Profile id={1} name="a" />);
	expect(summary()).toEqual([
		"Profile#0:passive:mount:",
		"Profile#1:layout:mount:",
		"Profile#2:passive:mount:",
	]);
});

test("update reports only fired effects and which deps changed", () => {
	const root = render(<Profile id={1} name="a" />);
	runs = [];
	act(() => root.render(<Profile id={1} name="b" />));
	expect(summary()).toEqual([
		"Profile#0:passive:deps-changed:1",
		"Profile#2:passive:no-deps:",
	]);
	expect(runs[0]?.prevDeps).toEqual([1, "a"]);
	expect(runs[0]?.nextDeps).toEqual([1, "b"]);
});

test("same deps do not count as a run", () => {
	const root = render(<Profile id={1} name="a" />);
	runs = [];
	act(() => root.render(<Profile id={1} name="a" />));
	expect(summary()).toEqual(["Profile#2:passive:no-deps:"]);
});

test("a new object with the same content counts as changed", () => {
	function Child({ filters }: { filters: { q: string } }) {
		useEffect(() => {}, [filters]);
		return null;
	}
	const root = render(<Child filters={{ q: "x" }} />);
	runs = [];
	act(() => root.render(<Child filters={{ q: "x" }} />));
	expect(summary()).toEqual(["Child#0:passive:deps-changed:0"]);
});

test("state updates inside the component are tracked", () => {
	let bump = () => {};
	function Counter() {
		const [n, setN] = useState(0);
		bump = () => setN((v) => v + 1);
		useEffect(() => {}, [n]);
		return null;
	}
	render(<Counter />);
	runs = [];
	act(() => bump());
	expect(summary()).toEqual(["Counter#0:passive:deps-changed:0"]);
});

test("stop() ends reporting", () => {
	stop();
	render(<Profile id={1} name="a" />);
	expect(runs).toEqual([]);
});
