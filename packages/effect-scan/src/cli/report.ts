import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toMarkdown } from "../markdown";
import type { Report } from "../store";
import { open, parseSteps, readReport, runStep } from "./browser";

export interface ReportOptions {
	url: string;
	/** Path to a JSON steps file. */
	steps?: string;
	/** Extra time to let effects and requests settle, ms. */
	wait?: number;
	headed?: boolean;
}

/** Load `url` with effect-scan injected, run the steps, return the report. */
export const collect = async (
	cwd: string,
	{ url, steps, wait = 1000, headed }: ReportOptions,
): Promise<Report> => {
	const actions = steps
		? parseSteps(readFileSync(join(cwd, steps), "utf8"))
		: [];
	const { browser, page } = await open(cwd, { headed });
	try {
		await page.goto(url, { waitUntil: "load" });
		for (const step of actions) await runStep(page, step);
		await page.waitForTimeout(wait);
		return await readReport(page);
	} finally {
		await browser.close();
	}
};

export const summary = (r: Report) =>
	`${r.summary.error} errors · ${r.summary.warning} warnings · ${r.summary.info} info · ${r.summary.effects} effect runs · ${r.summary.requests} requests`;

export const report = async (
	cwd: string,
	options: ReportOptions & { out?: string },
	log: (line: string) => void = console.log,
): Promise<number> => {
	const r = await collect(cwd, options);
	const out = join(cwd, options.out ?? ".");
	writeFileSync(
		join(out, "effect-scan-report.json"),
		JSON.stringify(r, null, 2),
	);
	writeFileSync(join(out, "effect-scan-report.md"), toMarkdown(r));
	log(summary(r));
	for (const f of r.findings)
		log(
			`  ${f.severity.padEnd(7)} ${f.rule} ${f.name} — ${f.component}: ${f.message}`,
		);
	log(
		`Wrote ${join(options.out ?? ".", "effect-scan-report.md")} and effect-scan-report.json`,
	);
	return 0;
};
