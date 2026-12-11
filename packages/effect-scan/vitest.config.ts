import { defineConfig } from "vitest/config";

// bippy must load before react-dom so React registers with its devtools hook.
export default defineConfig({
	test: { environment: "jsdom", setupFiles: ["bippy"] },
});
