# effect-scan

See why every React effect runs and which network requests it fires.

Work in progress. See `docs/PLAN.md`.

## Install

```sh
npx effect-scan init
```

Detects Next.js (app or pages router), React Router 7, TanStack Start, Vite, CRA / webpack or a plain `index.html` and adds a dev-only snippet that loads effect-scan before React. `--dry-run` shows the change first.

## Report for agents

```sh
npx effect-scan report http://localhost:3000 --steps steps.json
```

Opens the page in headless Chromium (needs `playwright` in your project), injects effect-scan before the app's scripts, runs the steps and writes `effect-scan-report.md` + `effect-scan-report.json`. Steps are a JSON array of `{ "goto": "/path" }`, `{ "click": "selector" }`, `{ "fill": "selector", "value": "text" }`, `{ "press": "Enter", "selector"?: "..." }` and `{ "wait": 500 | "selector" }`. `--wait ms` (default 1000) lets effects settle; `--headed` shows the browser.

## CI

```sh
npx effect-scan ci http://localhost:3000 --fail-on warning
```

Runs `report`, compares finding ids with `effect-scan-baseline.json` (missing = empty) and exits 1 only on new findings at or above `--fail-on` (`error`, `warning`, `info`). `--update-baseline` records the current findings so only regressions fail. Writes `effect-scan-new.md` with the new findings for a PR comment.

## GitHub Action

```yaml
# .github/workflows/effect-scan.yml
name: effect-scan
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - uses: ninadvyas/effect-scan@v1
        with:
          url: http://localhost:3000
          start: npm run dev
          # steps: effect-scan-steps.json
          # fail-on: warning   # error | warning | info
          # baseline: effect-scan-baseline.json
```

Starts the dev server, runs `effect-scan ci` (installing Playwright's Chromium on the fly), posts one pull request comment with the new findings and updates it on later pushes, and fails the job on new findings at or above `fail-on`. Commit a baseline (`npx effect-scan ci <url> --update-baseline`) so only regressions fail. Other inputs: `working-directory`, `wait`, `comment` (`"false"` to skip the comment), `version`, `cli`, `github-token`.

## Coding agents

```sh
npx effect-scan install            # or --agent claude|cursor|codex
```

Writes a Claude Code skill, a Cursor rule and an `AGENTS.md` section that tell the agent how to run `effect-scan report`, read the markdown and what each rule means. Safe to re-run. The website also serves `/llms.txt`.

## Live tools for agents (MCP)

```json
{ "mcpServers": { "effect-scan": { "command": "npx", "args": ["effect-scan", "mcp", "http://localhost:3000"] } } }
```

`effect-scan mcp [url] [--headed]` is a stdio MCP server. It opens the page in Chromium (Playwright) with effect-scan injected and gives the agent `open_page`, `get_report` (markdown or JSON), `get_findings` (optionally by severity), `run_steps` and `clear`. The browser starts on the first tool call.

In browsers that support WebMCP (`navigator.modelContext`), the page itself also registers `effect_scan_get_report`, `effect_scan_get_findings` and `effect_scan_clear` while effect-scan runs.
