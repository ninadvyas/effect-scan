// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { init, plan } from "./init";

const app = (files: Record<string, string>) => {
	const dir = mkdtempSync(join(tmpdir(), "effect-scan-init-"));
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, file)), { recursive: true });
		writeFileSync(join(dir, file), text);
	}
	return dir;
};
const pkg = (deps: Record<string, string>) =>
	JSON.stringify({ devDependencies: deps });
const quiet = () => {};
const run = (dir: string, opts = {}) =>
	init(dir, { install: false, ...opts }, quiet);
const text = (dir: string, file: string) =>
	readFileSync(join(dir, file), "utf8");

const LAYOUT = `import "./globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<head>
				<meta name="x" />
			</head>
			<body>{children}</body>
		</html>
	);
}
`;

describe("init: Vite", () => {
	const html = `<!doctype html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
	</head>
	<body>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
`;

	it("adds a dev-only module script to <head> and installs effect-scan", () => {
		const dir = app({
			"package.json": pkg({ vite: "^8.0.0" }),
			"pnpm-lock.yaml": "",
			"index.html": html,
		});
		const p = plan(dir);
		expect(p.framework).toBe("vite");
		expect(p.install).toEqual(["pnpm", "add", "-D", "effect-scan"]);
		expect(run(dir)).toBe(0);
		expect(text(dir, "index.html")).toBe(`<!doctype html>
<html lang="en">
	<head>
		<script type="module">
			if (import.meta.env.DEV) import("effect-scan/auto");
		</script>
		<meta charset="UTF-8" />
	</head>
	<body>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
`);
	});

	it("is idempotent and skips the install when effect-scan is a dependency", () => {
		const dir = app({
			"package.json": pkg({ vite: "^8.0.0", "effect-scan": "^1.0.0" }),
			"index.html": html,
		});
		expect(plan(dir).install).toBeNull();
		run(dir);
		const once = text(dir, "index.html");
		const second = plan(dir);
		expect(second.edits).toEqual([]);
		expect(second.done).toBe(join(dir, "index.html"));
		run(dir);
		expect(text(dir, "index.html")).toBe(once);
	});

	it("uses npm without a lockfile", () => {
		const dir = app({
			"package.json": pkg({ vite: "^8" }),
			"index.html": html,
		});
		expect(plan(dir).install).toEqual(["npm", "install", "-D", "effect-scan"]);
	});

	it("--dry-run prints a diff and writes nothing", () => {
		const dir = app({
			"package.json": pkg({ vite: "^8" }),
			"index.html": html,
		});
		const lines: string[] = [];
		init(dir, { dryRun: true }, (l) => lines.push(l));
		expect(text(dir, "index.html")).toBe(html);
		const out = lines.join("\n");
		expect(out).toContain(
			'+\t\t\tif (import.meta.env.DEV) import("effect-scan/auto");',
		);
		expect(out).toContain("Would run: npm install -D effect-scan");
	});

	it("prints instructions instead of editing an unusual file", () => {
		const dir = app({
			"package.json": pkg({ vite: "^8" }),
			"index.html": "<html><head></head><head></head></html>",
		});
		const lines: string[] = [];
		expect(init(dir, {}, (l) => lines.push(l))).toBe(1);
		expect(text(dir, "index.html")).toBe(
			"<html><head></head><head></head></html>",
		);
		expect(lines.join("\n")).toContain('import("effect-scan/auto")');
	});
});

describe("init: Next.js app router", () => {
	it("adds next/script with beforeInteractive inside <head>", () => {
		const dir = app({
			"package.json": pkg({ next: "16" }),
			"app/layout.tsx": LAYOUT,
		});
		expect(run(dir)).toBe(0);
		expect(text(dir, "app/layout.tsx")).toBe(`import Script from "next/script";
import "./globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<head>
				{process.env.NODE_ENV === "development" && (
					<Script
						src="//unpkg.com/effect-scan/dist/auto.global.js"
						crossOrigin="anonymous"
						strategy="beforeInteractive"
					/>
				)}
				<meta name="x" />
			</head>
			<body>{children}</body>
		</html>
	);
}
`);
		expect(plan(dir).edits).toEqual([]);
	});

	it("adds <head> when the layout has none (src/app, two-space indent)", () => {
		const dir = app({
			"package.json": pkg({ next: "16" }),
			"src/app/layout.jsx": `export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
		});
		run(dir);
		expect(text(dir, "src/app/layout.jsx")).toContain(`    <html lang="en">
      <head>
        {process.env.NODE_ENV === "development" && (
          <Script`);
	});

	it("bails out when next/script is imported under another name", () => {
		const src = LAYOUT.replace(
			'import "./globals.css";',
			'import S from "next/script";',
		);
		const dir = app({
			"package.json": pkg({ next: "16" }),
			"app/layout.tsx": src,
		});
		expect(run(dir)).toBe(1);
		expect(text(dir, "app/layout.tsx")).toBe(src);
	});
});

describe("init: Next.js pages router", () => {
	it("creates pages/_document.tsx when missing", () => {
		const dir = app({
			"package.json": pkg({ next: "15" }),
			"tsconfig.json": "{}",
			"pages/index.tsx": "export default () => null;",
		});
		expect(plan(dir).framework).toBe("next-pages");
		run(dir);
		const doc = text(dir, "pages/_document.tsx");
		expect(doc).toContain('import Script from "next/script";');
		expect(doc).toContain('strategy="beforeInteractive"');
		expect(plan(dir).edits).toEqual([]);
	});

	it("opens a self-closing <Head />", () => {
		const dir = app({
			"package.json": pkg({ next: "15" }),
			"pages/_document.js": `import { Head, Html, Main, NextScript } from "next/document";

export default function Document() {
	return (
		<Html>
			<Head />
			<body>
				<Main />
				<NextScript />
			</body>
		</Html>
	);
}
`,
		});
		run(dir);
		const doc = text(dir, "pages/_document.js");
		expect(doc).toContain(`			<Head>
				{process.env.NODE_ENV === "development" && (`);
		expect(doc).toContain("				)}\n			</Head>");
	});
});

it("explains what to do when nothing is detected", () => {
	const dir = app({ "package.json": pkg({}) });
	const lines: string[] = [];
	expect(init(dir, {}, (l) => lines.push(l))).toBe(1);
	expect(lines.join("\n")).toContain("auto.global.js");
});

describe("init: other frameworks", () => {
	const doc = (
		head: string,
	) => `export function Layout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			${head}
			<body>{children}</body>
		</html>
	);
}
`;
	const devScript = `{import.meta.env.DEV && (
					<script
						src="//unpkg.com/effect-scan/dist/auto.global.js"
						crossOrigin="anonymous"
					/>
				)}`;

	it("React Router 7: app/root.tsx <head>", () => {
		const dir = app({
			"package.json": pkg({ "@react-router/dev": "7", vite: "7" }),
			"index.html": "<html><head></head></html>",
			"app/root.tsx": doc("<head>\n\t\t\t\t<Meta />\n\t\t\t</head>"),
		});
		expect(plan(dir).framework).toBe("react-router");
		expect(run(dir)).toBe(0);
		expect(text(dir, "app/root.tsx")).toContain(
			`<head>\n\t\t\t\t${devScript}\n\t\t\t\t<Meta />`,
		);
		expect(text(dir, "index.html")).toBe("<html><head></head></html>");
		expect(plan(dir).edits).toEqual([]);
	});

	it("TanStack Start: src/routes/__root.tsx <head>", () => {
		const dir = app({
			"package.json": pkg({ "@tanstack/react-start": "1", vite: "7" }),
			"src/routes/__root.tsx": doc(
				"<head>\n\t\t\t\t<HeadContent />\n\t\t\t</head>",
			),
		});
		expect(plan(dir).framework).toBe("tanstack-start");
		run(dir);
		expect(text(dir, "src/routes/__root.tsx")).toContain(
			`<head>\n\t\t\t\t${devScript}\n\t\t\t\t<HeadContent />`,
		);
	});

	it("TanStack Start without a <head> prints instructions", () => {
		const dir = app({
			"package.json": pkg({ "@tanstack/react-start": "1" }),
			"src/routes/__root.tsx": "export const Route = createRootRoute({});\n",
		});
		expect(run(dir)).toBe(1);
	});

	const page = `<!doctype html>
<html>
  <head>
    <title>x</title>
  </head>
  <body></body>
</html>
`;
	const tag = `  <head>
    <!-- effect-scan: dev tool, a no-op on production React builds. Remove before deploying. -->
    <script src="//unpkg.com/effect-scan/dist/auto.global.js" crossorigin="anonymous"></script>
    <title>x</title>`;

	it("CRA: public/index.html", () => {
		const dir = app({
			"package.json": JSON.stringify({
				dependencies: { "react-scripts": "5" },
			}),
			"public/index.html": page,
		});
		expect(plan(dir).framework).toBe("cra");
		run(dir);
		expect(text(dir, "public/index.html")).toContain(tag);
		expect(plan(dir).install).toBeNull();
	});

	it("webpack: src/index.html", () => {
		const dir = app({
			"package.json": pkg({ webpack: "5" }),
			"src/index.html": page,
		});
		expect(plan(dir).framework).toBe("webpack");
		run(dir);
		expect(text(dir, "src/index.html")).toContain(tag);
	});

	it("plain HTML without package.json", () => {
		const dir = app({ "index.html": page });
		expect(plan(dir).framework).toBe("html");
		run(dir);
		expect(text(dir, "index.html")).toContain(tag);
		expect(plan(dir).edits).toEqual([]);
	});
});
