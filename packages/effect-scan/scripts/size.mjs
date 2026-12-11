// Bundle budget for the script-tag build: `pnpm size` after `pnpm build`.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = 60 * 1024;
const file = new URL("../dist/auto.global.js", import.meta.url);
const gz = gzipSync(readFileSync(file)).length;
console.log(
	`dist/auto.global.js: ${(gz / 1024).toFixed(1)}KB gzip (limit ${LIMIT / 1024}KB)`,
);
if (gz > LIMIT) process.exit(1);
