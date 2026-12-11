import { defineConfig } from "vitest/config";

// `pnpm bench`: commit-time overhead with a budget. Not part of `pnpm test` (timing-sensitive).
export default defineConfig({
	test: {
		include: ["bench/**/*.bench.tsx"],
		environment: "jsdom",
		setupFiles: ["bippy"],
		testTimeout: 120_000,
	},
});
