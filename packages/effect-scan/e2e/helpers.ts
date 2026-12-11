import { type ChildProcess, spawn } from "node:child_process";
import { cpSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

export const pkgDir = fileURLToPath(new URL("..", import.meta.url));
export const dist = (file: string) => `${pkgDir}dist/${file}`;
export const fixtures = fileURLToPath(
	new URL("../../../apps/fixtures/", import.meta.url),
);

/** Copy a fixture next to itself (so the repo's node_modules still resolve), minus node_modules. */
export const copyFixture = (name: string) => {
	const from = `${fixtures}${name}`;
	const to = `${fixtures}.tmp-${name}`;
	rmSync(to, { recursive: true, force: true });
	cpSync(from, to, {
		recursive: true,
		filter: (src) => !/node_modules|\.next/.test(src.slice(from.length)),
	});
	symlinkSync(`${from}/node_modules`, `${to}/node_modules`, "dir");
	return to;
};

export const freePort = () =>
	new Promise<number>((resolve) => {
		const s = createServer().listen(0, () => {
			const { port } = s.address() as { port: number };
			s.close(() => resolve(port));
		});
	});

export const waitForUrl = async (url: string, ms = 90_000) => {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		try {
			const res = await fetch(url);
			if (res.ok) return;
		} catch {}
		await new Promise((r) => setTimeout(r, 300));
	}
	throw new Error(`${url} did not come up`);
};

// Vitest sets NODE_ENV=test; the tools under test pick their own.
const { NODE_ENV: _, ...parentEnv } = process.env;
export const env = {
	...parentEnv,
	NEXT_TELEMETRY_DISABLED: "1",
	BROWSER: "none",
};

export const run = (cmd: string, args: string[], cwd: string): ChildProcess =>
	spawn(cmd, args, { cwd, stdio: "pipe", env });
