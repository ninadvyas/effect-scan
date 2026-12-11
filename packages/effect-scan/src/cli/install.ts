import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { RULES } from "../rule-info";

export const AGENTS = ["claude", "cursor", "codex"] as const;
export type Agent = (typeof AGENTS)[number];

const DESCRIPTION =
	"Find why React effects re-run, loop or leak and which component fired each network request (duplicates, waterfalls, races) with effect-scan. Use when a React app re-renders too much, an effect loops, or requests repeat.";

/** What an agent needs to know, shared by every format. */
export const guide = () => `# effect-scan

effect-scan explains why each React effect ran (which dependency changed, by name) and which component fired each network request. It flags the problems below with a fix for each.

## Get a report

1. Start the app's dev server. effect-scan stays off on production builds.
2. Run \`npx effect-scan report http://localhost:3000\` (needs Playwright in the project: \`npm i -D playwright && npx playwright install chromium\`). It injects effect-scan itself, so the app does not have to install it.
3. To reproduce a flow, pass \`--steps steps.json\`: a JSON array of \`{"goto": "/path"}\`, \`{"click": "selector"}\`, \`{"fill": "selector", "value": "text"}\`, \`{"press": "Enter", "selector": "optional"}\`, \`{"wait": 500}\` or \`{"wait": "selector"}\`. \`--wait 2000\` gives slow pages more time.
4. Read \`effect-scan-report.md\`: one section per finding with rule, component, message, source location and fix. \`effect-scan-report.json\` has the same data plus the raw effect and request events.
5. Fix the code, run the report again and check the finding is gone.

In a browser where the app loads effect-scan (\`npx effect-scan init\` adds a dev-only snippet), \`window.__EFFECT_SCAN__.getMarkdown()\` returns the same markdown, \`getReport()\` the JSON, \`clear()\` starts over.

For CI: \`npx effect-scan ci <url> --fail-on warning\` exits 1 on findings that are not in \`effect-scan-baseline.json\`; \`--update-baseline\` records the current ones.

## Rules

${Object.entries(RULES)
	.map(([id, r]) => `- ${id} ${r.name} (${r.severity}): ${r.fix}`)
	.join("\n")}
`;

const MARK_START = "<!-- effect-scan:start -->";
const MARK_END = "<!-- effect-scan:end -->";

const FILES: Record<
	Agent,
	{ file: string; content: (old: string | null) => string }
> = {
	claude: {
		file: ".claude/skills/effect-scan/SKILL.md",
		content: () =>
			`---\nname: effect-scan\ndescription: ${DESCRIPTION}\n---\n\n${guide()}`,
	},
	cursor: {
		file: ".cursor/rules/effect-scan.mdc",
		content: () =>
			`---\ndescription: ${DESCRIPTION}\nglobs:\nalwaysApply: false\n---\n\n${guide()}`,
	},
	codex: {
		file: "AGENTS.md",
		// One marked section; anything else in the file is left alone.
		content: (old) => {
			const section = `${MARK_START}\n${guide()
				.replace(/^# /m, "## ")
				.replace(/^## (?!effect-scan)/gm, "### ")}${MARK_END}\n`;
			if (!old) return section;
			const a = old.indexOf(MARK_START);
			const b = old.indexOf(MARK_END);
			if (a !== -1 && b > a)
				return old.slice(0, a) + section + old.slice(b + MARK_END.length + 1);
			return `${old.replace(/\n*$/, "\n\n")}${section}`;
		},
	},
};

export const install = (
	cwd: string,
	agents: readonly Agent[],
	log: (line: string) => void = console.log,
) => {
	for (const agent of agents) {
		const { file, content } = FILES[agent];
		const path = join(cwd, file);
		const old = existsSync(path) ? readFileSync(path, "utf8") : null;
		const next = content(old);
		if (next === old) {
			log(`${file} is up to date`);
			continue;
		}
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, next);
		log(`${old === null ? "Created" : "Updated"} ${file}`);
	}
	return 0;
};
