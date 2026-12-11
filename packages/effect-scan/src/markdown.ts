import type { Finding, Report, Severity } from "./store";

// Pure: also bundled into the CLI.
/** Markdown an agent can act on. */
export const toMarkdown = (report: Report) => {
	const order: Severity[] = ["error", "warning", "info"];
	const findings = [...report.findings].sort(
		(a, b) =>
			order.indexOf(a.severity) - order.indexOf(b.severity) ||
			b.count - a.count,
	);
	const lines = [
		"# effect-scan report",
		"",
		`${report.url ?? ""} · ${report.at}`,
		"",
		`${report.summary.error} errors · ${report.summary.warning} warnings · ${report.summary.info} info · ${report.summary.effects} effect runs · ${report.summary.requests} requests`,
		"",
	];
	if (!findings.length) lines.push("No problems found.");
	const sources = new Map<string, string>();
	for (const e of report.events)
		if (e.type === "effect" && e.source)
			sources.set(`${e.component}#${e.index}`, e.source);
	for (const f of findings)
		lines.push(
			findingMarkdown(
				f,
				f.effect === undefined
					? undefined
					: sources.get(`${f.component}#${f.effect}`),
			),
		);
	return lines.join("\n");
};

/** One finding as markdown, with the effect's source location when known. */
export const findingMarkdown = (f: Finding, source?: string) =>
	[
		`## ${f.rule} ${f.name} — ${f.component} (${f.severity}${f.count > 1 ? `, ${f.count}×` : ""})`,
		"",
		f.message,
		"",
		...(source ? [`Source: ${source}`, ""] : []),
		`Fix: ${f.fix}`,
		"",
	].join("\n");
