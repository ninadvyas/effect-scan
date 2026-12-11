import { act, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";
import { createStore, toMarkdown } from "./store";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => stop());

const mount = async (el: React.ReactNode) => {
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(el));
	return root;
};

let bump = () => {};
function NoDeps() {
	const [n, setN] = useState(0);
	bump = () => setN(n + 1);
	useEffect(() => {
		document.title = String(n);
	});
	return null;
}
function Loop() {
	const [n, setN] = useState(0);
	useEffect(() => {
		setN(n + 1);
	}, [n]);
	return null;
}
function Listener() {
	useEffect(() => {
		window.addEventListener("resize", () => {});
	}, []);
	return null;
}
function Measure() {
	const [w, setW] = useState(0);
	useLayoutEffect(() => {
		if (w === 0) setW(100);
	}, [w]);
	return null;
}

test("store dedupes findings and caps the event buffer", () => {
	const store = createStore(2);
	for (let i = 0; i < 3; i++)
		store.push({
			type: "effect",
			at: i,
			component: "A",
			fiberId: 1,
			index: 0,
			kind: "passive",
			reason: "mount",
			changed: [],
			duration: 0,
			setState: false,
		});
	store.addFinding({ rule: "E1", component: "A", message: "x" });
	const f = store.addFinding({ rule: "E1", component: "A", message: "y" });
	expect(f?.count).toBe(2);
	expect(f?.message).toBe("y");
	const report = store.getReport();
	expect(report.events).toHaveLength(2);
	expect(report.summary.effects).toBe(3);
	expect(report.summary.warning).toBe(1);
	store.setPaused(true);
	expect(store.addFinding({ rule: "E3", component: "B", message: "z" })).toBe(
		null,
	);
	expect(store.getFindings()).toHaveLength(1);
});

test("engine reports E1, E3, E5 and E8 through getReport()", async () => {
	start();
	await mount(
		<>
			<NoDeps />
			<Loop />
			<Listener />
			<Measure />
		</>,
	);
	for (let i = 0; i < 3; i++) await act(async () => bump());
	const report = globalThis.__EFFECT_SCAN__?.getReport();
	const rules = new Set(report?.findings.map((f) => f.rule));
	expect([...rules].sort()).toEqual(
		expect.arrayContaining(["E1", "E3", "E5", "E8"]),
	);
	const loop = report?.findings.find((f) => f.rule === "E3");
	expect(loop?.component).toBe("Loop");
	expect(loop?.severity).toBe("error");
	const md = globalThis.__EFFECT_SCAN__?.getMarkdown() ?? "";
	expect(md).toContain("## E3 effect-loop — Loop (error)");
	expect(md).toContain("Fix:");
});

test("log mode prints each new finding once", async () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	start({ log: true });
	await mount(<NoDeps />);
	for (let i = 0; i < 5; i++) await act(async () => bump());
	const lines = warn.mock.calls.filter((c) => String(c[0]).includes("E1"));
	expect(lines).toHaveLength(1);
	warn.mockRestore();
});

test("toMarkdown says when nothing was found", () => {
	expect(toMarkdown(createStore().getReport())).toContain("No problems found.");
});
