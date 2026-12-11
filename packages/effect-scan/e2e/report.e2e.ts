import { spawn, spawnSync } from "node:child_process";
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

interface Rpc {
	result: {
		protocolVersion: string;
		capabilities: object;
		serverInfo: { name: string };
		tools: { name: string }[];
	};
	error: { code: number };
}

/** Talk JSON-RPC to `effect-scan mcp` over stdio. */
const mcpClient = (args: string[] = []) => {
	const child = spawn("node", [dist("cli.mjs"), "mcp", ...args], { env });
	const waiting = new Map<number, (msg: unknown) => void>();
	const lines: string[] = [];
	let buf = "";
	child.stdout.on("data", (d) => {
		buf += d;
		for (let i = buf.indexOf("\n"); i !== -1; i = buf.indexOf("\n")) {
			const line = buf.slice(0, i);
			buf = buf.slice(i + 1);
			lines.push(line);
			const msg = JSON.parse(line);
			waiting.get(msg.id)?.(msg);
		}
	});
	let id = 0;
	const send = (method: string, params?: object) => {
		const n = ++id;
		child.stdin.write(
			`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`,
		);
		return new Promise<Rpc>((resolve) => waiting.set(n, resolve as never));
	};
	const call = async (name: string, args: object = {}) =>
		(await send("tools/call", { name, arguments: args })).result as unknown as {
			content: { text: string }[];
			isError?: boolean;
		};
	const close = () =>
		new Promise<number | null>((resolve) => {
			child.on("exit", resolve);
			child.stdin.end();
		});
	return { child, send, call, close, lines };
};

describe("mcp", () => {
	it("answers the JSON-RPC handshake without starting a browser", async () => {
		const c = mcpClient();
		const init = await c.send("initialize", {
			protocolVersion: "2025-06-18",
			capabilities: {},
			clientInfo: { name: "test", version: "1" },
		});
		expect(init.result.protocolVersion).toBe("2025-06-18");
		expect(init.result.capabilities).toEqual({ tools: {} });
		expect(init.result.serverInfo.name).toBe("effect-scan");
		c.child.stdin.write(
			`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
		);
		const list = await c.send("tools/list");
		expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual([
			"open_page",
			"get_report",
			"get_findings",
			"run_steps",
			"clear",
		]);
		expect((await c.send("nope")).error.code).toBe(-32601);
		const noPage = await c.call("get_report");
		expect(noPage.isError).toBe(true);
		expect(noPage.content[0]?.text).toContain("open_page");
		expect(await c.close()).toBe(0);
		expect(c.lines).toHaveLength(4);
	});

	it("opens the page and reads, drives and clears it", async () => {
		const c = mcpClient([url]);
		await c.send("initialize", { protocolVersion: "2025-06-18" });
		const findings = JSON.parse(
			(await c.call("get_findings")).content[0]?.text ?? "",
		);
		expect(findings.map((f: { id: string }) => f.id)).toContain("E1:Ticker#0");
		const steps = await c.call("run_steps", {
			steps: [{ click: "p" }, { wait: 100 }],
		});
		expect(steps.content[0]?.text).toContain("Ran 2 step(s).");
		const bad = await c.call("run_steps", { steps: [{ tap: "p" }] });
		expect(bad.isError).toBe(true);
		expect((await c.call("clear")).content[0]?.text).toBe("Cleared.");
		expect(
			(await c.call("get_findings", { severity: "error" })).content[0]?.text,
		).toBe("[]");
		const opened = await c.call("open_page", { url });
		expect(opened.content[0]?.text).toContain("E1 runs-every-render");
		expect(await c.close()).toBe(0);
	});
});
