---
"effect-scan": minor
---

Live tools for agents. In browsers with WebMCP (`navigator.modelContext.registerTool`), a running effect-scan registers `effect_scan_get_report`, `effect_scan_get_findings` and `effect_scan_clear` (guarded, unregistered on stop). `effect-scan mcp [url] [--headed]` is a dependency-free stdio MCP server that drives Chromium through Playwright with tools `open_page`, `get_report`, `get_findings`, `run_steps` and `clear`.
