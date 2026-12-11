import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

describe("ci", () => {
	const out = mkdtempSync(join(tmpdir(), "effect-scan-ci-"));
	afterAll(() => rmSync(out, { recursive: true, force: true }));
	const opts = ["--wait", "300"];

	it("fails on new findings, passes once they are in the baseline", () => {
		let r = cli(["ci", url, ...opts], out);
		expect(r.status, r.stderr).toBe(1);
		expect(r.stdout).toContain("No effect-scan-baseline.json yet");
		expect(readFileSync(join(out, "effect-scan-new.md"), "utf8")).toContain(
			"## E1 runs-every-render — Ticker",
		);

		r = cli(["ci", url, ...opts, "--fail-on", "error"], out);
		expect(r.status, r.stdout).toBe(0);

		r = cli(["ci", url, ...opts, "--update-baseline"], out);
		expect(r.status, r.stderr).toBe(0);
		const baseline = JSON.parse(
			readFileSync(join(out, "effect-scan-baseline.json"), "utf8"),
		);
		expect(baseline.findings).toContain("E1:Ticker#0");

		r = cli(["ci", url, ...opts], out);
		expect(r.status, r.stdout).toBe(0);
		expect(r.stdout).toContain("0 new");
	});

	it("rejects an unknown --fail-on", () => {
		const r = cli(["ci", url, "--fail-on", "loud"], out);
		expect(r.status).toBe(1);
		expect(r.stderr).toContain("--fail-on");
	});
});
