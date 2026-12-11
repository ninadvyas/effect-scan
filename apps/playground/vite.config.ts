import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fakeApi } from "./api";

export default defineConfig({
	plugins: [react(), fakeApi()],
	resolve: {
		alias: {
			"effect-scan": fileURLToPath(
				new URL("../../packages/effect-scan/src/index.ts", import.meta.url),
			),
		},
	},
});
