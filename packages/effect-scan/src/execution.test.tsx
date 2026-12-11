import { act, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
	type EffectExecution,
	type EffectRun,
	getCurrentEffect,
	scanEffects,
} from "./effects";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let execs: EffectExecution[] = [];
let stop: () => void;
beforeEach(() => {
	execs = [];
	stop = scanEffects({ onExecute: (e) => execs.push(e) });
});
afterEach(() => stop());

const render = async (node: React.ReactNode) => {
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(node));
	await Promise.resolve();
	return root;
};
const byName = (c: string) => execs.filter((e) => e.run.component === c);

function Quiet() {
	useEffect(() => () => {}, []);
	return null;
}
function Cascade() {
	const [v, setV] = useState(0);
	useEffect(() => {
		if (v === 0) setV(1);
	}, [v]);
	return null;
}
function Steps() {
	const [v, setV] = useState(0);
	useEffect(() => {
		if (v < 3) setV(v + 1);
	}, [v]);
	return null;
}
function Slow() {
	useEffect(() => {
		const end = performance.now() + 25;
		while (performance.now() < end) {}
	}, []);
	return null;
}
function Measure() {
	const [h, setH] = useState(0);
	useLayoutEffect(() => {
		if (h === 0) setH(10);
	}, [h]);
	return null;
}
function LayoutQuiet() {
	useLayoutEffect(() => {}, []);
	return null;
}
let seen: EffectRun | null = null;
function Watcher() {
	useEffect(() => {
		seen = getCurrentEffect();
	}, []);
	return null;
}

test("quiet effect: no state update, cleanup returned, duration measured", async () => {
	await render(<Quiet />);
	const [e] = byName("Quiet");
	expect(e?.setState).toBe(false);
	expect(e?.returnedCleanup).toBe(true);
	expect(e?.duration).toBeGreaterThanOrEqual(0);
});

test("effect that sets state is flagged as a cascade", async () => {
	await render(<Cascade />);
	const flags = byName("Cascade").map((e) => e.setState);
	expect(flags[0]).toBe(true);
	expect(flags.at(-1)).toBe(false);
});

test("every run that sets state is flagged, not only the first", async () => {
	await render(<Steps />);
	expect(byName("Steps").map((e) => e.setState)).toEqual([
		true,
		true,
		true,
		false,
	]);
});

test("slow effect reports its duration", async () => {
	await render(<Slow />);
	expect(byName("Slow")[0]?.duration).toBeGreaterThanOrEqual(20);
});

test("layout effect that sets state is flagged; quiet one is not", async () => {
	await render(
		<>
			<Measure />
			<LayoutQuiet />
		</>,
	);
	expect(byName("Measure")[0]).toMatchObject({
		setState: true,
		duration: null,
	});
	expect(byName("LayoutQuiet")[0]).toMatchObject({ setState: false });
});

test("getCurrentEffect points at the running effect, null outside", async () => {
	await render(<Watcher />);
	expect(seen?.component).toBe("Watcher");
	expect(getCurrentEffect()).toBeNull();
});
