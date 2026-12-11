#!/usr/bin/env node
import { parseArgs } from "node:util";
import { init } from "./cli/init";

const HELP = `effect-scan: see why React effects run and which component fired each request

Usage
  effect-scan init [--dry-run] [--no-install]   add the dev-only snippet to this app

Options
  --dry-run      print the changes instead of writing them
  --no-install   don't add effect-scan to devDependencies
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
			help: { type: "boolean", short: "h" },
		},
	});
	const [command] = positionals;
	if (values.help || !command) {
		console.log(HELP);
		return values.help ? 0 : 1;
	}
	if (command === "init")
		return init(process.cwd(), {
			dryRun: values["dry-run"],
			install: values.install,
		});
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
