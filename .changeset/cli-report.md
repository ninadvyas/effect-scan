---
"effect-scan": minor
---

`effect-scan report <url>` opens the page in Chromium through Playwright (an optional peer dependency), injects effect-scan before the page's own scripts, runs an optional `--steps steps.json` (`goto`, `click`, `fill`, `press`, `wait`), waits `--wait` ms and writes `effect-scan-report.md` + `effect-scan-report.json`. If the page already loads effect-scan, the second copy steps aside. `toMarkdown` moved to its own module (same export).
