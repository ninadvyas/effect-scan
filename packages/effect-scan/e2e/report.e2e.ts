import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Report } from "../src/store";
import { copyFixture, dist, env, freePort, run, waitForUrl } from "./helpers";

// The Vite fixture without `init`: report injects effect-scan itself.
let url = "";
let stopServer = () => {};
beforeAll(async () => {
	const dir = copyFixture("vite");
	const port = await freePort();
	const server = run(
		"node",
		["node_modules/vite/bin/vite.js", "--port", `${port}`, "--strictPort"],
		dir,
	);
	url = `http://localhost:${port}/`;
	stopServer = () => {
		server.kill();
		rmSync(dir, { recursive: true, force: true });
	};
	await waitForUrl(url);
});
afterAll(() => stopServer());

const cli = (args: string[], cwd: string) =>
	spawnSync("node", [dist("cli.mjs"), ...args], { cwd, encoding: "utf8", env });

it("writes markdown + JSON reports with the planted bug", () => {
	const out = mkdtempSync(join(tmpdir(), "effect-scan-report-"));
	writeFileSync(
		join(out, "steps.json"),
		JSON.stringify([
			{ wait: "p" },
			{ click: "p" },
			{ press: "Tab" },
			{ wait: 100 },
		]),
	);
	const r = cli(["report", url, "--steps", "steps.json", "--wait", "500"], out);
	expect(r.status, r.stderr).toBe(0);
	expect(r.stdout).toMatch(/\d+ warnings/);
	expect(r.stdout).toContain("E1 runs-every-render — Ticker");
	const json = JSON.parse(
		readFileSync(join(out, "effect-scan-report.json"), "utf8"),
	) as Report;
	expect(json.findings.map((f) => f.id)).toContain("E1:Ticker#0");
	expect(readFileSync(join(out, "effect-scan-report.md"), "utf8")).toContain(
		"## E1 runs-every-render — Ticker",
	);
	rmSync(out, { recursive: true, force: true });
});

it("rejects a bad steps file before opening a browser", () => {
	const out = mkdtempSync(join(tmpdir(), "effect-scan-report-"));
	writeFileSync(join(out, "steps.json"), '[{"tap":"x"}]');
	const r = cli(["report", url, "--steps", "steps.json"], out);
	expect(r.status).toBe(1);
	expect(r.stderr).toContain("Step 1");
	rmSync(out, { recursive: true, force: true });
});
