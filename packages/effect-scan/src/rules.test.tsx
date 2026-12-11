import { act, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { scanEffects } from "./effects";
import { createDepRules, type DepFinding, isSameContent } from "./rules";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let stop = () => {};
afterEach(() => stop());

const setup = () => {
	const found: DepFinding[] = [];
	const rules = createDepRules({ onFinding: (f) => found.push(f) });
	stop = scanEffects({
		onRun: rules.observeRun,
		onExecute: rules.observeExecution,
	});
	return found;
};

test("isSameContent compares structure, not identity", () => {
	expect(isSameContent({ q: "a", n: [1, 2] }, { q: "a", n: [1, 2] })).toBe(
		true,
	);
	expect(isSameContent({ q: "a" }, { q: "b" })).toBe(false);
	expect(
		isSameContent(
			() => 1,
			() => 1,
		),
	).toBe(true);
	const a: Record<string, unknown> = {};
	a.self = a;
	const b: Record<string, unknown> = {};
	b.self = b;
	expect(isSameContent(a, b)).toBe(true);
});

let rerender = () => {};
function Results({ filters }: { filters: { q: string } }) {
	useEffect(() => {}, [filters]);
	return null;
}
function Page() {
	const [n, setN] = useState(0);
	rerender = () => setN(n + 1);
	return <Results filters={{ q: "react" }} />;
}
function Title() {
	const [n, setN] = useState(0);
	rerender = () => setN(n + 1);
	useEffect(() => {
		document.title = String(n);
	});
	return null;
}
function Real({ id }: { id: number }) {
	useEffect(() => {}, [id]);
	return null;
}

test("E2: same-content object traced to the parent that passes it", async () => {
	const found = setup();
	await act(async () =>
		createRoot(document.createElement("div")).render(<Page />),
	);
	for (let i = 0; i < 3; i++) await act(async () => rerender());
	expect(found).toHaveLength(1);
	const f = found[0];
	expect(f?.rule).toBe("E2");
	if (f?.rule !== "E2") return;
	expect(f.run.component).toBe("Results");
	expect(f.deps).toEqual([
		{ index: 0, kind: "object", prop: "filters", createdIn: "Page" },
	]);
});

test("E1: effect without dependency array, after 3 runs", async () => {
	const found = setup();
	await act(async () =>
		createRoot(document.createElement("div")).render(<Title />),
	);
	for (let i = 0; i < 3; i++) await act(async () => rerender());
	expect(found.map((f) => [f.rule, f.run.component])).toEqual([
		["E1", "Title"],
	]);
});

test("real changes are not flagged", async () => {
	const found = setup();
	const root = createRoot(document.createElement("div"));
	for (let id = 0; id < 5; id++)
		await act(async () => root.render(<Real id={id} />));
	expect(found).toEqual([]);
});

test("E6: StrictMode double run on mount", async () => {
	const found = setup();
	await act(async () =>
		createRoot(document.createElement("div")).render(
			<StrictMode>
				<Real id={1} />
			</StrictMode>,
		),
	);
	expect(found.map((f) => [f.rule, f.run.component])).toEqual([["E6", "Real"]]);
});
