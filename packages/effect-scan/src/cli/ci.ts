import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toMarkdown } from "../markdown";
import type { Finding, Report, Severity } from "../store";
import { collect, type ReportOptions, summary } from "./report";

const LEVELS: Severity[] = ["error", "warning", "info"];
export const isSeverity = (s: string): s is Severity =>
	(LEVELS as string[]).includes(s);

export interface Comparison {
	/** Findings not in the baseline. */
	fresh: Finding[];
	/** New findings at or above the threshold: these fail the run. */
	failing: Finding[];
	/** Baseline ids not seen this run. */
	gone: string[];
}

export const compare = (
	report: Report,
	baseline: string[],
	failOn: Severity,
): Comparison => {
	const known = new Set(baseline);
	const seen = new Set(report.findings.map((f) => f.id));
	const fresh = report.findings.filter((f) => !known.has(f.id));
	const limit = LEVELS.indexOf(failOn);
	return {
		fresh,
		failing: fresh.filter((f) => LEVELS.indexOf(f.severity) <= limit),
		gone: baseline.filter((id) => !seen.has(id)),
	};
};

/** Markdown for a PR comment: only the new findings. */
export const newFindingsMarkdown = (report: Report, c: Comparison) => {
	const by = (s: Severity) => c.fresh.filter((f) => f.severity === s).length;
	const body = toMarkdown({
		...report,
		findings: c.fresh,
		summary: {
			...report.summary,
			error: by("error"),
			warning: by("warning"),
			info: by("info"),
		},
	}).replace("# effect-scan report", "# effect-scan: new findings");
	return c.gone.length
		? `${body}\n${c.gone.length} baseline finding(s) no longer seen. Run \`effect-scan ci --update-baseline\` to drop them.\n`
		: body;
};

const readBaseline = (file: string): string[] | null => {
	if (!existsSync(file)) return null;
	const data = JSON.parse(readFileSync(file, "utf8"));
	if (!Array.isArray(data?.findings))
		throw new Error(`${file} is not an effect-scan baseline.`);
	return data.findings.map(String);
};

export interface CiOptions extends ReportOptions {
	baseline?: string;
	failOn?: Severity;
	updateBaseline?: boolean;
	out?: string;
}

export const ci = async (
	cwd: string,
	{
		baseline = "effect-scan-baseline.json",
		failOn = "warning",
		updateBaseline,
		out = ".",
		...options
	}: CiOptions,
	log: (line: string) => void = console.log,
): Promise<number> => {
	const file = join(cwd, baseline);
	const known = updateBaseline ? [] : readBaseline(file);
	const report = await collect(cwd, options);
	const ids = report.findings.map((f) => f.id).sort();
	if (updateBaseline) {
		writeFileSync(
			file,
			`${JSON.stringify({ version: 1, findings: ids }, null, 2)}\n`,
		);
		log(`${summary(report)}\nWrote ${baseline} with ${ids.length} finding(s).`);
		return 0;
	}
	if (!known) log(`No ${baseline} yet: every finding counts as new.`);
	const c = compare(report, known ?? [], failOn);
	const dir = join(cwd, out);
	writeFileSync(
		join(dir, "effect-scan-report.json"),
		JSON.stringify(report, null, 2),
	);
	writeFileSync(join(dir, "effect-scan-report.md"), toMarkdown(report));
	writeFileSync(
		join(dir, "effect-scan-new.md"),
		newFindingsMarkdown(report, c),
	);
	log(summary(report));
	for (const f of c.fresh)
		log(
			`  new ${f.severity.padEnd(7)} ${f.rule} ${f.name} — ${f.component}: ${f.message}`,
		);
	log(
		`${c.fresh.length} new, ${c.failing.length} at or above "${failOn}", ${c.gone.length} fixed since the baseline.`,
	);
	return c.failing.length ? 1 : 0;
};
