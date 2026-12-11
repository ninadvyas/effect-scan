import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { scanEffects } from "./effects";
import { createLoopDetector, type EffectLoop } from "./loops";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let stop = () => {};
afterEach(() => stop());

let count = 0;
function Looper() {
	const [items, setItems] = useState<number[]>([]);
	count = items.length;
	useEffect(() => {
		if (items.length < 100) setItems([...items, items.length]);
	}, [items]);
	return null;
}
function Settles() {
	const [v, setV] = useState(0);
	useEffect(() => {
		if (v < 3) setV(v + 1);
	}, [v]);
	return null;
}

const run = async (node: React.ReactNode, breaker: boolean) => {
	const loops: EffectLoop[] = [];
	const detector = createLoopDetector({
		breaker,
		onLoop: (l) => loops.push(l),
	});
	stop = scanEffects({
		onExecute: detector.observe,
		shouldRun: detector.shouldRun,
	});
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(node));
	return loops;
};

test("reports a set-state loop once", async () => {
	const loops = await run(<Looper />, false);
	expect(loops).toHaveLength(1);
	expect(loops[0]?.run.component).toBe("Looper");
	expect(loops[0]?.count).toBe(10);
	expect(count).toBe(100);
});

test("breaker stops the loop", async () => {
	const loops = await run(<Looper />, true);
	expect(loops).toHaveLength(1);
	expect(count).toBeLessThanOrEqual(11);
});

test("a few set-state runs that settle are not a loop", async () => {
	expect(await run(<Settles />, true)).toHaveLength(0);
});

test("setBreaker turns the breaker on while running", async () => {
	const detector = createLoopDetector();
	stop = scanEffects({
		onExecute: detector.observe,
		shouldRun: detector.shouldRun,
	});
	detector.setBreaker(true);
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(<Looper />));
	expect(count).toBeLessThanOrEqual(11);
});
