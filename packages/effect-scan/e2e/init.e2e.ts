import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { chromium } from "playwright";
import { afterAll, describe, expect, it } from "vitest";
import type { Report } from "../src/store";
import { copyFixture, dist, freePort, run, waitForUrl } from "./helpers";

const cases = [
	{
		name: "vite",
		file: "index.html",
		dev: (port: number) => [
			"node_modules/vite/bin/vite.js",
			"--port",
			`${port}`,
			"--strictPort",
		],
	},
	{
		name: "next",
		file: "app/layout.jsx",
		dev: (port: number) => [
			"node_modules/next/dist/bin/next",
			"dev",
			"-p",
			`${port}`,
		],
	},
];

const browser = await chromium.launch();
afterAll(() => browser.close());

describe.each(cases)("init + dev server: $name", ({ name, file, dev }) => {
	it("finds the planted E1 bug", async () => {
		const dir = copyFixture(name);
		const before = readFileSync(`${dir}/${file}`, "utf8");
		const cli = spawnSync("node", [dist("cli.mjs"), "init", "--no-install"], {
			cwd: dir,
			encoding: "utf8",
		});
		expect(cli.status, cli.stdout + cli.stderr).toBe(0);
		expect(readFileSync(`${dir}/${file}`, "utf8")).not.toBe(before);

		const port = await freePort();
		const server = run("node", dev(port), dir);
		let log = "";
		server.stdout?.on("data", (d) => (log += d));
		server.stderr?.on("data", (d) => (log += d));
		const page = await browser.newPage();
		try {
			const url = `http://localhost:${port}/`;
			await waitForUrl(url).catch((e) => {
				throw new Error(`${e.message}\n${log}`);
			});
			// The snippet loads the script from unpkg; serve the local build instead.
			await page.route("**/effect-scan/dist/auto.global.js", (route) =>
				route.fulfill({
					contentType: "text/javascript",
					body: readFileSync(dist("auto.global.js"), "utf8"),
				}),
			);
			await page.goto(url);
			const report = await page
				.waitForFunction(
					() => {
						const r = globalThis.__EFFECT_SCAN__?.getReport();
						return r?.findings.some((f) => f.rule === "E1") && r;
					},
					null,
					{ timeout: 30_000 },
				)
				.then((h) => h.jsonValue() as Promise<Report>);
			const e1 = report.findings.find((f) => f.rule === "E1");
			expect(e1?.component).toBe("Ticker");
		} finally {
			await page.close();
			server.kill();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
