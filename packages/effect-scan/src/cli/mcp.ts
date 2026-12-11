import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { toMarkdown } from "../markdown";
import { open, parseSteps, readReport, runStep, type Session } from "./browser";

const version = (() => {
	try {
		return JSON.parse(
			readFileSync(new URL("../package.json", import.meta.url), "utf8"),
		).version as string;
	} catch {
		return "0.0.0";
	}
})();

const obj = (
	properties: Record<string, unknown> = {},
	required: string[] = [],
) => ({
	type: "object",
	properties,
	...(required.length ? { required } : {}),
});

export const TOOLS = [
	{
		name: "open_page",
		description:
			"Open a URL of a React dev server in Chromium with effect-scan injected (replaces the current page).",
		inputSchema: obj({ url: { type: "string" } }, ["url"]),
	},
	{
		name: "get_report",
		description:
			"effect-scan report for the open page: why effects ran, effect and network findings with fixes. Markdown by default.",
		inputSchema: obj({
			format: { type: "string", enum: ["markdown", "json"] },
		}),
	},
	{
		name: "get_findings",
		description: "Findings as JSON, optionally only one severity.",
		inputSchema: obj({
			severity: { type: "string", enum: ["error", "warning", "info"] },
		}),
	},
	{
		name: "run_steps",
		description:
			'Drive the open page: array of {"goto"}, {"click": selector}, {"fill": selector, "value"}, {"press": key, "selector"?}, {"wait": ms | selector}.',
		inputSchema: obj({ steps: { type: "array", items: { type: "object" } } }, [
			"steps",
		]),
	},
	{
		name: "clear",
		description:
			"Clear findings and events on the open page, e.g. before reproducing a bug.",
		inputSchema: obj(),
	},
];

type Args = Record<string, unknown>;

/** Tool calls against one lazily started browser. */
const createTools = (cwd: string, startUrl?: string, headed?: boolean) => {
	let session: Session | null = null;
	const page = async (url?: string) => {
		session ??= await open(cwd, { headed });
		const target =
			url ?? (session.page.url() === "about:blank" ? startUrl : undefined);
		if (target) {
			await session.page.goto(target, { waitUntil: "load" });
			// Let mount effects and first requests settle.
			await session.page.waitForTimeout(1000);
		}
		if (session.page.url() === "about:blank")
			throw new Error("No page open yet: call open_page with a URL.");
		return session.page;
	};
	const call = async (name: string, args: Args): Promise<string> => {
		switch (name) {
			case "open_page": {
				if (typeof args.url !== "string") throw new Error("url is required.");
				const p = await page(args.url);
				return `Opened ${p.url()}.\n\n${toMarkdown(await readReport(p))}`;
			}
			case "get_report": {
				const report = await readReport(await page());
				return args.format === "json"
					? JSON.stringify(report)
					: toMarkdown(report);
			}
			case "get_findings": {
				const { findings } = await readReport(await page());
				return JSON.stringify(
					findings.filter(
						(f) => !args.severity || f.severity === args.severity,
					),
					null,
					2,
				);
			}
			case "run_steps": {
				const p = await page();
				for (const step of parseSteps(JSON.stringify(args.steps)))
					await runStep(p, step);
				await p.waitForTimeout(500);
				return `Ran ${(args.steps as unknown[]).length} step(s).\n\n${toMarkdown(await readReport(p))}`;
			}
			case "clear": {
				const p = await page();
				await p.evaluate(() => globalThis.__EFFECT_SCAN__?.clear());
				return "Cleared.";
			}
			default:
				throw new Error(`Unknown tool: ${name}`);
		}
	};
	return { call, close: () => session?.browser.close() };
};

interface Message {
	jsonrpc: "2.0";
	id?: number | string | null;
	method?: string;
	params?: Args;
}

/** Minimal MCP server over stdio: newline-delimited JSON-RPC 2.0. */
export const mcp = (
	cwd: string,
	{ url, headed }: { url?: string; headed?: boolean } = {},
	input: NodeJS.ReadableStream = process.stdin,
	write: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> => {
	const tools = createTools(cwd, url, headed);
	const reply = (id: Message["id"], body: object) =>
		write(JSON.stringify({ jsonrpc: "2.0", id, ...body }));
	const handle = async (msg: Message) => {
		const { id, method, params = {} } = msg;
		if (id === undefined || id === null) return; // notification
		try {
			if (method === "initialize")
				return reply(id, {
					result: {
						protocolVersion:
							typeof params.protocolVersion === "string"
								? params.protocolVersion
								: "2025-06-18",
						capabilities: { tools: {} },
						serverInfo: { name: "effect-scan", version },
					},
				});
			if (method === "ping") return reply(id, { result: {} });
			if (method === "tools/list")
				return reply(id, { result: { tools: TOOLS } });
			if (method === "tools/call") {
				try {
					const text = await tools.call(
						String(params.name),
						(params.arguments as Args) ?? {},
					);
					return reply(id, { result: { content: [{ type: "text", text }] } });
				} catch (e) {
					const text = e instanceof Error ? e.message : String(e);
					return reply(id, {
						result: { content: [{ type: "text", text }], isError: true },
					});
				}
			}
			reply(id, {
				error: { code: -32601, message: `Method not found: ${method}` },
			});
		} catch (e) {
			reply(id, { error: { code: -32603, message: String(e) } });
		}
	};
	// One call at a time: tools share one page.
	let queue = Promise.resolve();
	const lines = createInterface({ input });
	lines.on("line", (line) => {
		if (!line.trim()) return;
		let msg: Message;
		try {
			msg = JSON.parse(line);
		} catch {
			return reply(null, { error: { code: -32700, message: "Parse error" } });
		}
		queue = queue.then(() => handle(msg));
	});
	return new Promise((resolve) =>
		lines.on("close", () =>
			queue
				.then(() => tools.close())
				.then(
					() => resolve(0),
					() => resolve(0),
				),
		),
	);
};
