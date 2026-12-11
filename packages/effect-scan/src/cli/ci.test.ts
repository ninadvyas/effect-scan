// @vitest-environment node
import { expect, it } from "vitest";
import type { Finding, Report } from "../store";
import { compare, newFindingsMarkdown } from "./ci";

const finding = (id: string, severity: Finding["severity"]): Finding => ({
	id,
	rule: id.slice(0, 2) as Finding["rule"],
	name: "rule",
	severity,
	component: id.split(":")[1] ?? "",
	message: `${id} message`,
	evidence: {},
	fix: "fix it",
	count: 1,
	firstAt: 0,
	lastAt: 0,
});
const report = (findings: Finding[]): Report => ({
	version: 1,
	url: "http://localhost:3000/",
	at: "2026-12-12T00:00:00.000Z",
	summary: { error: 0, warning: 0, info: 0, effects: 3, requests: 1 },
	findings,
	events: [],
});
const r = report([
	finding("E3:Loop#0", "error"),
	finding("E1:Ticker#0", "warning"),
	finding("E4:Ticker#1", "info"),
]);

it("splits new, failing and gone findings by threshold", () => {
	const c = compare(r, ["E1:Ticker#0", "N1:/api"], "warning");
	expect(c.fresh.map((f) => f.id)).toEqual(["E3:Loop#0", "E4:Ticker#1"]);
	expect(c.failing.map((f) => f.id)).toEqual(["E3:Loop#0"]);
	expect(c.gone).toEqual(["N1:/api"]);
	expect(compare(r, [], "info").failing).toHaveLength(3);
	expect(compare(r, [], "error").failing).toHaveLength(1);
	expect(compare(r, ["E3:Loop#0"], "error").failing).toHaveLength(0);
});

it("PR markdown lists only the new findings", () => {
	const md = newFindingsMarkdown(
		r,
		compare(r, ["E1:Ticker#0", "N1:/api"], "warning"),
	);
	expect(md).toContain("# effect-scan: new findings");
	expect(md).toContain("1 errors · 0 warnings · 1 info");
	expect(md).toContain("E3:Loop#0 message");
	expect(md).not.toContain("E1:Ticker#0 message");
	expect(md).toContain("1 baseline finding(s) no longer seen");
});
