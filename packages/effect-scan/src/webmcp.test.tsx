import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { start, stop } from "./start";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Tool = {
	name: string;
	execute: (input?: object) => Promise<{ content: { text: string }[] }>;
};
const nav = navigator as { modelContext?: unknown };
afterEach(() => {
	stop();
	delete nav.modelContext;
});

function NoDeps() {
	const [n, setN] = useState(0);
	useEffect(() => {
		if (n < 3) setN(n + 1);
	});
	return null;
}

test("registers WebMCP tools that read and clear the report, and unregisters on stop", async () => {
	const tools = new Map<string, Tool>();
	const unregister = vi.fn();
	nav.modelContext = {
		registerTool: (tool: Tool) => {
			tools.set(tool.name, tool);
			return { unregister };
		},
	};
	start();
	expect([...tools.keys()]).toEqual([
		"effect_scan_get_report",
		"effect_scan_get_findings",
		"effect_scan_clear",
	]);
	await act(async () =>
		createRoot(document.createElement("div")).render(<NoDeps />),
	);
	const call = async (name: string, input?: object) =>
		(await tools.get(name)?.execute(input))?.content[0]?.text ?? "";
	expect(await call("effect_scan_get_report")).toContain(
		"## E1 runs-every-render — NoDeps",
	);
	const findings = JSON.parse(
		await call("effect_scan_get_findings", { severity: "warning" }),
	);
	expect(findings.map((f: { rule: string }) => f.rule)).toContain("E1");
	expect(
		JSON.parse(await call("effect_scan_get_findings", { severity: "error" })),
	).toEqual([]);
	expect(await call("effect_scan_clear")).toBe("Cleared.");
	expect(JSON.parse(await call("effect_scan_get_findings"))).toEqual([]);
	stop();
	expect(unregister).toHaveBeenCalledTimes(3);
});

test("a broken modelContext never stops effect-scan from starting", () => {
	nav.modelContext = {
		registerTool: () => {
			throw new Error("nope");
		},
	};
	expect(start()).not.toBeNull();
	expect(globalThis.__EFFECT_SCAN__).toBeDefined();
});
