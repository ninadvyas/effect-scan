import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const CDN = "//unpkg.com/effect-scan/dist/auto.global.js";

export type Framework =
	| "next-app"
	| "next-pages"
	| "react-router"
	| "tanstack-start"
	| "vite"
	| "cra"
	| "webpack"
	| "html";

export interface Edit {
	file: string;
	/** Empty for a new file. */
	before: string;
	after: string;
}

export interface Plan {
	framework: Framework | null;
	edits: Edit[];
	/** Command that adds effect-scan to devDependencies, when the snippet imports it. */
	install: string[] | null;
	/** File that already loads effect-scan. */
	done?: string;
	/** Instructions to print when a file can't be edited safely. */
	manual?: string;
}

const read = (file: string) => {
	try {
		return readFileSync(file, "utf8");
	} catch {
		return null;
	}
};
const readPkg = (cwd: string) => {
	try {
		return JSON.parse(read(join(cwd, "package.json")) ?? "{}");
	} catch {
		return {};
	}
};
const first = (cwd: string, files: string[]) =>
	files.map((f) => join(cwd, f)).find((f) => existsSync(f)) ?? null;
const jsx = (base: string) =>
	["tsx", "jsx", "js", "ts"].map((ext) => `${base}.${ext}`);

const unit = (src: string) => (src.includes("\n\t") ? "\t" : "  ");
const indentAt = (src: string, at: number) => {
	const start = src.lastIndexOf("\n", at - 1) + 1;
	return /^[ \t]*/.exec(src.slice(start))?.[0] ?? "";
};
const block = (lines: string[], indent: string, u: string) =>
	lines.map((l) => indent + l.replaceAll("\t", u)).join("\n");

/** Insert `lines` as the first children of the one tag matching `open`. Null unless exactly one match. */
export const insertAfterTag = (
	src: string,
	open: RegExp,
	lines: string[],
): string | null => {
	const matches = [...src.matchAll(new RegExp(open, "g"))];
	const m = matches[0];
	if (matches.length !== 1 || m?.index === undefined) return null;
	const at = m.index + m[0].length;
	const indent = indentAt(src, m.index);
	const u = unit(src);
	const rest = src.slice(at);
	const tail = rest.startsWith("\n") ? "" : `\n${indent}`;
	return `${src.slice(0, at)}\n${block(lines, indent + u, u)}${tail}${rest}`;
};

/** Add an import after any "use ..." directives. */
const addImport = (src: string, line: string) => {
	if (src.includes(line)) return src;
	const directive = /^(\s*(["'])use [a-z ]+\2;?[ \t]*\n)+/.exec(src);
	const at = directive ? directive[0].length : 0;
	return `${src.slice(0, at)}${line}\n${src.slice(at)}`;
};

const HEAD = /<head(\s[^>]*)?>/;
const SCRIPT_IMPORT = 'import Script from "next/script";';
const nextLines = [
	'{process.env.NODE_ENV === "development" && (',
	"\t<Script",
	`\t\tsrc="${CDN}"`,
	'\t\tcrossOrigin="anonymous"',
	'\t\tstrategy="beforeInteractive"',
	"\t/>",
	")}",
];
const viteDevLines = [
	"{import.meta.env.DEV && (",
	"\t<script",
	`\t\tsrc="${CDN}"`,
	'\t\tcrossOrigin="anonymous"',
	"\t/>",
	")}",
];
const viteHtmlLines = [
	'<script type="module">',
	'\tif (import.meta.env.DEV) import("effect-scan/auto");',
	"</script>",
];
const htmlLines = [
	"<!-- effect-scan: dev tool, a no-op on production React builds. Remove before deploying. -->",
	`<script src="${CDN}" crossorigin="anonymous"></script>`,
];

/** What `init` inserts, per framework (also used for manual instructions). */
export const SNIPPETS: Record<Framework, { where: string; code: string[] }> = {
	"next-app": {
		where: `app/layout.tsx, inside <head>, with \`${SCRIPT_IMPORT}\``,
		code: nextLines,
	},
	"next-pages": {
		where: `pages/_document.tsx, inside <Head>, with \`${SCRIPT_IMPORT}\``,
		code: nextLines,
	},
	"react-router": { where: "app/root.tsx, inside <head>", code: viteDevLines },
	"tanstack-start": {
		where: "src/routes/__root.tsx, inside <head>",
		code: viteDevLines,
	},
	vite: { where: "index.html, first thing in <head>", code: viteHtmlLines },
	cra: { where: "public/index.html, first thing in <head>", code: htmlLines },
	webpack: {
		where: "your HTML template, first thing in <head>",
		code: htmlLines,
	},
	html: {
		where: "index.html, first thing in <head> (before React loads)",
		code: htmlLines,
	},
};

const manual = (fw: Framework, why: string) =>
	`${why}\nAdd this to ${SNIPPETS[fw].where}:\n\n${block(SNIPPETS[fw].code, "  ", "  ")}\n`;

const DOCUMENT = `import { Head, Html, Main, NextScript } from "next/document";
${SCRIPT_IMPORT}

export default function Document() {
	return (
		<Html lang="en">
			<Head>
${block(nextLines, "\t\t\t\t", "\t")}
			</Head>
			<body>
				<Main />
				<NextScript />
			</body>
		</Html>
	);
}
`;

export const packageManager = (cwd: string) => {
	for (let dir = cwd; ; dir = dirname(dir)) {
		if (existsSync(join(dir, "pnpm-lock.yaml"))) return "pnpm";
		if (existsSync(join(dir, "yarn.lock"))) return "yarn";
		if (existsSync(join(dir, "bun.lock")) || existsSync(join(dir, "bun.lockb")))
			return "bun";
		if (existsSync(join(dir, "package-lock.json"))) return "npm";
		if (dirname(dir) === dir) return "npm";
	}
};

export const detect = (cwd: string): Framework | null => {
	const pkg = readPkg(cwd);
	const has = (name: string) =>
		!!(pkg.dependencies?.[name] || pkg.devDependencies?.[name]);
	if (has("next"))
		return first(cwd, [...jsx("app/layout"), ...jsx("src/app/layout")])
			? "next-app"
			: "next-pages";
	if (has("@react-router/dev")) return "react-router";
	if (has("@tanstack/react-start")) return "tanstack-start";
	if (has("vite") && existsSync(join(cwd, "index.html"))) return "vite";
	if (has("react-scripts")) return "cra";
	if (has("webpack")) return "webpack";
	if (existsSync(join(cwd, "index.html"))) return "html";
	return null;
};

/** The edits `init` would make, without touching disk. */
export const plan = (cwd: string): Plan => {
	const framework = detect(cwd);
	const result: Plan = { framework, edits: [], install: null };
	if (!framework) {
		result.manual =
			"Could not detect Next.js, React Router, TanStack Start, Vite, webpack or an index.html here.\n" +
			"Load effect-scan before React, in development only:\n\n" +
			`  <script src="${CDN}" crossorigin="anonymous"></script>\n\n` +
			'or as the first import of your entry file: import "effect-scan/auto";\n';
		return result;
	}
	const edit = (file: string | null, apply: (src: string) => string | null) => {
		const src = file && read(file);
		if (!file || src == null) {
			result.manual = manual(framework, "Could not find the file to edit.");
			return;
		}
		if (src.includes("effect-scan")) {
			result.done = file;
			return;
		}
		const after = apply(src);
		if (after === null)
			result.manual = manual(framework, `Could not edit ${file} safely.`);
		else result.edits.push({ file, before: src, after });
	};
	// A different default import of next/script would clash with ours.
	const nextScript = (src: string, body: string | null) =>
		/from ["']next\/script["']/.test(src) && !src.includes(SCRIPT_IMPORT)
			? null
			: body && addImport(body, SCRIPT_IMPORT);

	switch (framework) {
		case "next-app":
			edit(
				first(cwd, [...jsx("app/layout"), ...jsx("src/app/layout")]),
				(src) =>
					nextScript(
						src,
						insertAfterTag(src, HEAD, nextLines) ??
							insertAfterTag(src, /<html(\s[^>]*)?>/, [
								"<head>",
								...nextLines.map((l) => `\t${l}`),
								"</head>",
							]),
					),
			);
			break;
		case "next-pages": {
			const doc = first(cwd, [
				...jsx("pages/_document"),
				...jsx("src/pages/_document"),
			]);
			const pages = first(cwd, ["pages", "src/pages"]);
			if (!doc && pages) {
				const ext = existsSync(join(cwd, "tsconfig.json")) ? "tsx" : "jsx";
				result.edits.push({
					file: join(pages, `_document.${ext}`),
					before: "",
					after: DOCUMENT,
				});
				break;
			}
			edit(doc, (src) => {
				const open = src.replace(/<Head\s*\/>/, "<Head></Head>");
				return nextScript(
					src,
					insertAfterTag(open, /<Head(\s[^>]*[^/])?>/, nextLines),
				);
			});
			break;
		}
		case "react-router":
			edit(first(cwd, jsx("app/root")), (src) =>
				insertAfterTag(src, HEAD, viteDevLines),
			);
			break;
		case "tanstack-start":
			edit(
				first(cwd, [...jsx("src/routes/__root"), ...jsx("app/routes/__root")]),
				(src) => insertAfterTag(src, HEAD, viteDevLines),
			);
			break;
		case "vite": {
			edit(join(cwd, "index.html"), (src) =>
				insertAfterTag(src, HEAD, viteHtmlLines),
			);
			const pkg = readPkg(cwd);
			if (
				result.edits.length &&
				!pkg.dependencies?.["effect-scan"] &&
				!pkg.devDependencies?.["effect-scan"]
			) {
				const pm = packageManager(cwd);
				result.install = [
					pm,
					pm === "npm" ? "install" : "add",
					"-D",
					"effect-scan",
				];
			}
			break;
		}
		default:
			edit(
				first(
					cwd,
					framework === "html"
						? ["index.html"]
						: ["public/index.html", "src/index.html", "index.html"],
				),
				(src) => insertAfterTag(src, HEAD, htmlLines),
			);
	}
	return result;
};

/** Minimal diff: the changed middle of two texts. */
export const diff = (file: string, before: string, after: string) => {
	const a = before ? before.split("\n") : [];
	const b = after.split("\n");
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (
		end < a.length - start &&
		end < b.length - start &&
		a[a.length - 1 - end] === b[b.length - 1 - end]
	)
		end++;
	return [
		`--- ${before ? file : "/dev/null"}`,
		`+++ ${file}`,
		`@@ line ${start + 1} @@`,
		...a.slice(start, a.length - end).map((l) => `-${l}`),
		...b.slice(start, b.length - end).map((l) => `+${l}`),
	].join("\n");
};

export const init = (
	cwd: string,
	{ dryRun = false, install = true } = {},
	log: (line: string) => void = console.log,
): number => {
	const p = plan(cwd);
	if (p.framework) log(`Detected ${p.framework}.`);
	if (p.done) log(`effect-scan is already set up in ${p.done}.`);
	for (const e of p.edits) {
		if (dryRun) log(diff(e.file, e.before, e.after));
		else {
			writeFileSync(e.file, e.after);
			log(`Updated ${e.file}`);
		}
	}
	if (p.install && install) {
		const [cmd = "npm", ...args] = p.install;
		if (dryRun) log(`Would run: ${p.install.join(" ")}`);
		else {
			log(`Running: ${p.install.join(" ")}`);
			const r = spawnSync(cmd, args, {
				cwd,
				stdio: "inherit",
				shell: process.platform === "win32",
			});
			if (r.status !== 0) {
				log(`Install failed. Run it yourself: ${p.install.join(" ")}`);
				return 1;
			}
		}
	}
	if (p.manual) {
		log(p.manual);
		return 1;
	}
	if (p.edits.length && !dryRun)
		log(
			"Done. Start the dev server; Alt+Shift+E toggles the effect-scan panel.",
		);
	return 0;
};
