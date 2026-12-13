// Bakes the rendered page into dist/*.html so search engines and link
// previews see the content without running JavaScript. React replaces it on load.
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { preview } from "vite";

// Playwright is installed once, in the package workspace.
const require = createRequire(
	new URL("../../../packages/effect-scan/package.json", import.meta.url),
);
const { chromium } = require("playwright");

const pages = [
	["/", "dist/index.html"],
	["/docs/", "dist/docs/index.html"],
];

const server = await preview({
	preview: { port: 4317, strictPort: true },
	logLevel: "warn",
});
const browser = await chromium.launch();
try {
	for (const [path, file] of pages) {
		const page = await browser.newPage();
		await page.goto(`http://localhost:4317${path}`, {
			waitUntil: "networkidle",
		});
		await page.waitForSelector("#root > *");
		const html = await page.$eval("#root", (el) => el.innerHTML);
		await page.close();
		const shell = await readFile(file, "utf8");
		if (!shell.includes('<div id="root"></div>'))
			throw new Error(`${file}: empty #root not found`);
		await writeFile(
			file,
			shell.replace('<div id="root"></div>', `<div id="root">${html}</div>`),
		);
		console.log(`prerendered ${path} (${(html.length / 1024).toFixed(0)} KB)`);
	}
} finally {
	await browser.close();
	await server.close();
}
