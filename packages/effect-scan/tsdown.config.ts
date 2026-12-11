import { defineConfig } from "tsdown";

export default defineConfig([
	{
		entry: ["src/index.ts", "src/auto.ts"],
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
]);
