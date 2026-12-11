import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fakeApi } from "./api";

const src = (file: string) =>
	fileURLToPath(
		new URL(`../../packages/effect-scan/src/${file}`, import.meta.url),
	);

export default defineConfig({
	plugins: [react(), fakeApi()],
	resolve: {
		alias: [
			{ find: /^effect-scan$/, replacement: src("index.ts") },
			{ find: /^effect-scan\/auto$/, replacement: src("auto.ts") },
		],
	},
});
