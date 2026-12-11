import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { copyFixture, dist, env, freePort, run, waitForUrl } from "./helpers";

it("does nothing on a production React build", async () => {
	const dir = copyFixture("vite");
	const vite = "node_modules/vite/bin/vite.js";
	const build = spawnSync("node", [vite, "build"], {
		cwd: dir,
		encoding: "utf8",
		env,
	});
	expect(build.status, build.stderr).toBe(0);
	const port = await freePort();
	const server = run(
		"node",
		[vite, "preview", "--port", `${port}`, "--strictPort"],
		dir,
	);
	const browser = await chromium.launch();
	try {
		await waitForUrl(`http://localhost:${port}/`);
		const page = await browser.newPage();
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		page.on("console", (m) => m.type() === "warning" && errors.push(m.text()));
		await page.addInitScript({
			content: readFileSync(dist("auto.global.js"), "utf8"),
		});
		await page.goto(`http://localhost:${port}/`);
		await page.waitForFunction(() => document.title === "tick 5");
		const state = await page.evaluate(() => ({
			api: typeof globalThis.__EFFECT_SCAN__,
			nativeFetch: fetch.toString().includes("[native code]"),
			toolbar: document.querySelectorAll("[data-effect-scan]").length,
		}));
		expect(state).toEqual({ api: "undefined", nativeFetch: true, toolbar: 0 });
		expect(errors).toEqual([]);
	} finally {
		await browser.close();
		server.kill();
		rmSync(dir, { recursive: true, force: true });
	}
});
