#!/usr/bin/env node
import { parseArgs } from "node:util";
import { ci, isSeverity } from "./cli/ci";
import { init } from "./cli/init";
import { AGENTS, type Agent, install } from "./cli/install";
import { mcp } from "./cli/mcp";
import { report } from "./cli/report";

const HELP = `effect-scan: see why React effects run and which component fired each request

Usage
  effect-scan init [--dry-run] [--no-install]
      Add the dev-only snippet to this app.
  effect-scan report <url> [--steps steps.json] [--wait ms] [--out dir] [--headed]
      Open <url> in Chromium (Playwright) with effect-scan injected, run the steps,
      write effect-scan-report.md + effect-scan-report.json.
  effect-scan ci <url> [report options] [--baseline file] [--fail-on level] [--update-baseline]
      Run report, compare finding ids with the baseline, exit 1 on new findings at or
      above --fail-on. Also writes effect-scan-new.md (new findings, for a PR comment).
  effect-scan install [--agent claude|cursor|codex|all]
      Teach coding agents to use effect-scan: .claude/skills/effect-scan/SKILL.md,
      .cursor/rules/effect-scan.mdc and a section in AGENTS.md (default: all).
  effect-scan mcp [url] [--headed]
      MCP server on stdio with browser tools: open_page, get_report, get_findings,
      run_steps, clear. Add to an agent as: { "command": "npx", "args": ["effect-scan", "mcp"] }

Options
  --dry-run      print the changes instead of writing them
  --no-install   don't add effect-scan to devDependencies
  --steps        JSON array of {goto}, {click}, {fill, value}, {press, selector?}, {wait: ms | selector}
  --wait         time to let effects and requests settle after the steps (default 1000 ms)
  --out          directory for the report files (default: current directory)
  --headed       show the browser window
  --baseline     baseline file (default effect-scan-baseline.json; missing = empty)
  --fail-on      error | warning | info (default warning)
  --update-baseline  write the current findings to the baseline and exit 0
  -h, --help     show this help
`;

const main = async (argv: string[]): Promise<number> => {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		allowNegative: true,
		options: {
			"dry-run": { type: "boolean" },
			install: { type: "boolean" },
			steps: { type: "string" },
			wait: { type: "string" },
			out: { type: "string" },
			headed: { type: "boolean" },
			baseline: { type: "string" },
			"fail-on": { type: "string" },
			"update-baseline": { type: "boolean" },
			agent: { type: "string" },
			help: { type: "boolean", short: "h" },
		},
	});
	const [command, url] = positionals;
	const wait = values.wait === undefined ? undefined : Number(values.wait);
	if (wait !== undefined && !(wait >= 0))
		throw new Error("--wait takes milliseconds.");
	if (values.help || !command) {
		console.log(HELP);
		return values.help ? 0 : 1;
	}
	if (command === "init")
		return init(process.cwd(), {
			dryRun: values["dry-run"],
			install: values.install,
		});
	if (command === "report") {
		if (!url) throw new Error("Usage: effect-scan report <url>");
		return report(process.cwd(), { url, ...values, wait });
	}
	if (command === "ci") {
		if (!url) throw new Error("Usage: effect-scan ci <url>");
		const failOn = values["fail-on"] ?? "warning";
		if (!isSeverity(failOn))
			throw new Error("--fail-on takes error, warning or info.");
		return ci(process.cwd(), {
			url,
			...values,
			wait,
			failOn,
			updateBaseline: values["update-baseline"],
		});
	}
	if (command === "install") {
		const agent = values.agent ?? "all";
		if (agent !== "all" && !AGENTS.includes(agent as Agent))
			throw new Error("--agent takes claude, cursor, codex or all.");
		return install(process.cwd(), agent === "all" ? AGENTS : [agent as Agent]);
	}
	if (command === "mcp")
		return mcp(process.cwd(), { url, headed: values.headed });
	console.error(`Unknown command: ${command}\n\n${HELP}`);
	return 1;
};

main(process.argv.slice(2)).then(
	(code) => {
		process.exitCode = code;
	},
	(error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	},
);
