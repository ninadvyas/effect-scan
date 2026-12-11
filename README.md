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
