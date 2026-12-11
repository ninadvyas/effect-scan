import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { createCleanupDetector, type MissingCleanup } from "./cleanup";
import { scanEffects } from "./effects";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const timers: ReturnType<typeof setInterval>[] = [];
let stop = () => {};
afterEach(() => {
	stop();
	for (const t of timers) clearInterval(t);
});

const noop = () => {};
function Leaky() {
	useEffect(() => {
		window.addEventListener("resize", noop);
		timers.push(setInterval(noop, 1000));
	}, []);
	return null;
}
function Tidy() {
	useEffect(() => {
		window.addEventListener("resize", noop);
		const t = setInterval(noop, 1000);
		return () => {
			window.removeEventListener("resize", noop);
			clearInterval(t);
		};
	}, []);
	return null;
}
function OneShot() {
	useEffect(() => {
		setTimeout(noop, 0);
	}, []);
	return null;
}

const run = async (node: React.ReactNode) => {
	const found: MissingCleanup[] = [];
	const detector = createCleanupDetector({
		onMissingCleanup: (m) => found.push(m),
	});
	const stopScan = scanEffects({ onExecute: detector.observe });
	stop = () => {
		stopScan();
		detector.stop();
	};
	await act(async () => createRoot(document.createElement("div")).render(node));
	return found;
};

test("flags a listener and interval with no cleanup", async () => {
	const found = await run(<Leaky />);
	expect(found).toHaveLength(1);
	expect(found[0]?.run.component).toBe("Leaky");
	expect(found[0]?.registrations).toEqual([
		{ kind: "listener", detail: "window resize" },
		{ kind: "interval", detail: "setInterval 1000ms" },
	]);
});

test("effects that clean up, or only set a timeout, are fine", async () => {
	expect(
		await run(
			<>
				<Tidy />
				<OneShot />
			</>,
		),
	).toEqual([]);
});

test("stop() restores the browser APIs", async () => {
	const original = EventTarget.prototype.addEventListener;
	const detector = createCleanupDetector();
	expect(EventTarget.prototype.addEventListener).not.toBe(original);
	detector.stop();
	expect(EventTarget.prototype.addEventListener).toBe(original);
});
