#!/usr/bin/env node
import { parseArgs } from "node:util";
import { init } from "./cli/init";
import { report } from "./cli/report";

const HELP = `effect-scan: see why React effects run and which component fired each request

Usage
  effect-scan init [--dry-run] [--no-install]
      Add the dev-only snippet to this app.
  effect-scan report <url> [--steps steps.json] [--wait ms] [--out dir] [--headed]
      Open <url> in Chromium (Playwright) with effect-scan injected, run the steps,
      write effect-scan-report.md + effect-scan-report.json.

Options
  --dry-run      print the changes instead of writing them
  --no-install   don't add effect-scan to devDependencies
  --steps        JSON array of {goto}, {click}, {fill, value}, {press, selector?}, {wait: ms | selector}
  --wait         time to let effects and requests settle after the steps (default 1000 ms)
  --out          directory for the report files (default: current directory)
  --headed       show the browser window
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
