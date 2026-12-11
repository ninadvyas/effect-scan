import { defineConfig } from "vitest/config";

// `pnpm bench`: commit-time overhead with a budget. Not part of `pnpm test` (timing-sensitive).
export default defineConfig({
	test: {
		include: ["bench/**/*.bench.tsx"],
		environment: "jsdom",
		setupFiles: ["bippy"],
		testTimeout: 120_000,
		// Shared CI runners swing ~±5 points between runs of the same code (10% / 17.6% / 10.2%
		// seen). A real regression fails every attempt; a noisy neighbour rarely fails three.
		retry: 2,
	},
});
