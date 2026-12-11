import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser, Page } from "playwright";
import type { Report } from "../store";

const INSTALL =
	"This command drives a browser with Playwright. Install it in your project:\n\n" +
	"  npm install -D playwright && npx playwright install chromium\n";

/** Playwright (or playwright-core) from next to effect-scan, else from the current project. */
const loadPlaywright = async (cwd: string) => {
	for (const name of ["playwright", "playwright-core"]) {
		try {
			return (await import(name)) as typeof import("playwright");
		} catch {}
		try {
			const path = createRequire(join(cwd, "package.json")).resolve(name);
			return (await import(
				pathToFileURL(path).href
			)) as typeof import("playwright");
		} catch {}
	}
	throw new Error(INSTALL);
};

export type Step =
	| { goto: string }
	| { click: string }
	| { fill: string; value: string }
	| { press: string; selector?: string }
	| { wait: number | string };

/** Parse and check a steps file: a JSON array of actions. */
export const parseSteps = (json: string): Step[] => {
	const steps: unknown = JSON.parse(json);
	if (!Array.isArray(steps)) throw new Error("Steps must be a JSON array.");
	for (const [i, s] of steps.entries()) {
		const ok =
			s &&
			typeof s === "object" &&
			(typeof s.goto === "string" ||
				typeof s.click === "string" ||
				(typeof s.fill === "string" && typeof s.value === "string") ||
				typeof s.press === "string" ||
				typeof s.wait === "number" ||
				typeof s.wait === "string");
		if (!ok)
			throw new Error(
				`Step ${i + 1} is not one of {goto}, {click}, {fill, value}, {press, selector?}, {wait: ms | selector}: ${JSON.stringify(s)}`,
			);
	}
	return steps as Step[];
};

export const runStep = async (page: Page, step: Step) => {
	if ("goto" in step)
		await page.goto(new URL(step.goto, page.url()).href, { waitUntil: "load" });
	else if ("click" in step) await page.click(step.click);
	else if ("fill" in step) await page.fill(step.fill, step.value);
	else if ("press" in step)
		await (step.selector
			? page.press(step.selector, step.press)
			: page.keyboard.press(step.press));
	else if (typeof step.wait === "number") await page.waitForTimeout(step.wait);
	else await page.waitForSelector(step.wait);
};

/** The browser build, injected before page scripts. A copy already on the page defers to it. */
const script = () =>
	readFileSync(new URL("./auto.global.js", import.meta.url), "utf8");

export interface Session {
	browser: Browser;
	page: Page;
}

export const open = async (
	cwd: string,
	{ headed = false }: { headed?: boolean } = {},
): Promise<Session> => {
	const { chromium } = await loadPlaywright(cwd);
	const browser = await chromium.launch({ headless: !headed });
	const page = await browser.newPage();
	await page.addInitScript({ content: script() });
	return { browser, page };
};

export const readReport = async (page: Page): Promise<Report> => {
	const report = await page.evaluate(
		() => globalThis.__EFFECT_SCAN__?.getReport() ?? null,
	);
	if (!report)
		throw new Error(
			`effect-scan is not running on ${page.url()}. It only runs on development React builds: start your dev server, not a production build.`,
		);
	return report;
};
