import { defineConfig } from "tsdown";

export default defineConfig([
	{
		entry: [
			"src/index.ts",
			"src/auto.ts",
			"src/tanstack-query.ts",
			"src/swr.ts",
			"src/http.ts",
		],
		format: ["esm", "cjs"],
		dts: true,
	},
	{
		// `<script src="effect-scan/dist/auto.global.js">` before the app bundle.
		entry: { auto: "src/auto.ts" },
		format: "iife",
		platform: "browser",
		minify: true,
		deps: { alwaysBundle: [/^bippy/] },
		outputOptions: { entryFileNames: "[name].global.js" },
	},
	{
		// `npx effect-scan ...`: Node built-ins only.
		entry: { cli: "src/cli.ts" },
		format: "esm",
		platform: "node",
		dts: false,
	},
]);
