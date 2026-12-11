// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { AGENTS, install } from "./install";

const quiet = () => {};
const read = (dir: string, file: string) =>
	readFileSync(join(dir, file), "utf8");

it("writes the Claude skill, Cursor rule and AGENTS.md section, idempotently", () => {
	const dir = mkdtempSync(join(tmpdir(), "effect-scan-install-"));
	writeFileSync(join(dir, "AGENTS.md"), "# Project\n\nUse pnpm.\n");
	install(dir, AGENTS, quiet);
	const skill = read(dir, ".claude/skills/effect-scan/SKILL.md");
	expect(skill).toMatch(/^---\nname: effect-scan\ndescription: .+\n---\n/);
	expect(skill).toContain("npx effect-scan report http://localhost:3000");
	expect(skill).toContain("- E3 effect-loop (error):");
	expect(skill).toContain("- N8 after-unmount (info):");
	expect(read(dir, ".cursor/rules/effect-scan.mdc")).toMatch(
		/^---\ndescription: .+\nglobs:\nalwaysApply: false\n---\n/,
	);
	const agents = read(dir, "AGENTS.md");
	expect(
		agents.startsWith(
			"# Project\n\nUse pnpm.\n\n<!-- effect-scan:start -->\n## effect-scan\n",
		),
	).toBe(true);
	expect(agents).toContain("### Rules");

	const lines: string[] = [];
	install(dir, AGENTS, (l) => lines.push(l));
	expect(lines.every((l) => l.endsWith("is up to date"))).toBe(true);
	expect(read(dir, "AGENTS.md")).toBe(agents);
});

it("replaces an old section in place and keeps what follows", () => {
	const dir = mkdtempSync(join(tmpdir(), "effect-scan-install-"));
	writeFileSync(
		join(dir, "AGENTS.md"),
		"# P\n\n<!-- effect-scan:start -->\nold\n<!-- effect-scan:end -->\n\n## Later\n",
	);
	install(dir, ["codex"], quiet);
	const text = read(dir, "AGENTS.md");
	expect(text).not.toContain("\nold\n");
	expect(text.endsWith("<!-- effect-scan:end -->\n\n## Later\n")).toBe(true);
	expect(text.match(/effect-scan:start/g)).toHaveLength(1);
});
