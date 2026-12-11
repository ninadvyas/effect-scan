import type { Severity } from "./rule-info";
import type { Report } from "./store";

interface Api {
	getReport: () => Report;
	getMarkdown: () => string;
	clear: () => void;
}
interface ModelContext {
	registerTool?: (tool: unknown) => { unregister?: () => void } | undefined;
}

const text = (t: string) => ({ content: [{ type: "text", text: t }] });

/**
 * Exposes effect-scan to in-browser agents through WebMCP (`navigator.modelContext`), when the
 * browser has it. Returns an unregister function. Never throws.
 */
export const registerWebMcpTools = (api: Api): (() => void) => {
	try {
		const mc = (
			globalThis.navigator as { modelContext?: ModelContext } | undefined
		)?.modelContext;
		if (typeof mc?.registerTool !== "function") return () => {};
		const tools = [
			{
				name: "effect_scan_get_report",
				description:
					"effect-scan report for this page as markdown: every effect / network finding with its component, cause and fix.",
				inputSchema: { type: "object", properties: {} },
				execute: async () => text(api.getMarkdown()),
			},
			{
				name: "effect_scan_get_findings",
				description:
					"effect-scan findings as JSON (rule, severity, component, message, evidence, fix), optionally only one severity.",
				inputSchema: {
					type: "object",
					properties: {
						severity: { type: "string", enum: ["error", "warning", "info"] },
					},
				},
				execute: async (input?: { severity?: Severity }) =>
					text(
						JSON.stringify(
							api
								.getReport()
								.findings.filter(
									(f) => !input?.severity || f.severity === input.severity,
								),
						),
					),
			},
			{
				name: "effect_scan_clear",
				description:
					"Clear effect-scan's findings and events, e.g. before reproducing a bug.",
				inputSchema: { type: "object", properties: {} },
				execute: async () => {
					api.clear();
					return text("Cleared.");
				},
			},
		];
		const handles = tools.map((tool) => {
			try {
				return mc.registerTool?.(tool);
			} catch {
				return undefined;
			}
		});
		return () => {
			for (const h of handles) {
				try {
					h?.unregister?.();
				} catch {}
			}
		};
	} catch {
		return () => {};
	}
};
