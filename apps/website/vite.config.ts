import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [react()],
	// Source maps let the live demos read dependency names, same as in a dev build.
	build: { sourcemap: true },
	resolve: {
		alias: {
			"effect-scan": fileURLToPath(
				new URL("../../packages/effect-scan/src/index.ts", import.meta.url),
			),
		},
	},
});
