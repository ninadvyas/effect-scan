# effect-scan

## 1.0.0

### Major Changes

- 1.0: effects, network, overlay + toolbar, CLI (init, report, ci, install, mcp), GitHub Action, TanStack Query / SWR / axios / ky adapters.

### Minor Changes

- 0ac62c9: axios and ky: library labelling now also reads Turbopack chunk names, and is covered by tests on real Chrome, Firefox, Safari and webpack stacks. New `trackAxios(instance)` and `trackKy(instance)` from `effect-scan/http` return a wrapped client that remembers the calling effect, event and call site at call time, so requests sent after an async axios interceptor or ky's microtask keep their owner.
- 0c6c805: SWR adapter: add `effectScanSWR` from `effect-scan/swr` to `<SWRConfig value={{ use: [effectScanSWR] }}>` and every SWR request is labelled with its key, why SWR fetched (mount, focus, reconnect, interval, revalidate) and the component using it. Refetch storms of one key show up as N9. `swr` is an optional peer.
- dab14f0: TanStack Query adapter: `trackQueryClient(queryClient)` from `effect-scan/tanstack-query` labels every request with its query key, why it fetched (mount, focus, reconnect, invalidate, refetch, interval, prefetch) and the component that uses the query. New rule N9 refetch-storm: one query key fetched 5 or more times within 2 seconds. `@tanstack/query-core` is an optional peer; effect-scan only reads it structurally.
- d34fe5b: `effect-scan ci <url>` runs `report`, compares finding ids with `effect-scan-baseline.json` and exits 1 only when there are new findings at or above `--fail-on` (`error`, `warning` (default) or `info`). `--update-baseline` records the current findings. Besides the full report it writes `effect-scan-new.md` with just the new findings, ready for a PR comment.
- 2825c1e: `effect-scan init` also supports React Router 7 (framework mode, `app/root.tsx`), TanStack Start (`src/routes/__root.tsx`), both gated on `import.meta.env.DEV`, and CRA / webpack / plain HTML (`<script>` tag at the top of `<head>` in `public/index.html`, `src/index.html` or `index.html`).
- 202826c: New `effect-scan` CLI with `init`: detects Next.js (app or pages router) or Vite and adds a dev-only snippet that loads effect-scan before React. Next gets a `next/script` with `strategy="beforeInteractive"` gated on `NODE_ENV === "development"`; Vite gets an `import.meta.env.DEV` module script in `index.html` and effect-scan in devDependencies. `--dry-run` prints the diff, a second run changes nothing, and files it can't edit safely get printed instructions instead.
- c498d58: `effect-scan install [--agent claude|cursor|codex|all]` teaches coding agents to use effect-scan: a Claude Code skill (`.claude/skills/effect-scan/SKILL.md`), a Cursor rule (`.cursor/rules/effect-scan.mdc`) and a marked section in `AGENTS.md` (added once, updated in place). Rule metadata (`RULES`) moved to its own module; the export is unchanged.
- 852d2e3: `effect-scan report <url>` opens the page in Chromium through Playwright (an optional peer dependency), injects effect-scan before the page's own scripts, runs an optional `--steps steps.json` (`goto`, `click`, `fill`, `press`, `wait`), waits `--wait` ms and writes `effect-scan-report.md` + `effect-scan-report.json`. If the page already loads effect-scan, the second copy steps aside. `toMarkdown` moved to its own module (same export).
- 73f50b1: Name each effect's dependencies as written in source (`[filters, user.id]`), including effects inside custom hooks.
- 90df802: Rules E1 (effect without dependency array), E2 (dependency with the same content but a new identity, traced to the parent that passes it) and E6 (StrictMode double run on mount).
- 35b9fd0: Track what each effect does when it runs: time spent, whether it set state (cascading render, or sync re-render for layout effects), whether it returned a cleanup. `getCurrentEffect()` tells which effect body is running.
- d5e1673: Detect which effects run on each commit, why (mount, no deps, deps changed) and which dependency positions changed.
- ea397e2: Detect effects stuck in a set-state loop (rule E3) and, opt-in, stop running a looping effect's body so the tab survives.
- 9a3c83d: Flag effects that add an event listener, interval or observer and return no cleanup (rule E5).
- 95f2f1d: Add the event store, findings model (E1–E8 with severity and fix hints), `start()`, `window.__EFFECT_SCAN__.getReport()` / `getMarkdown()` and a console log mode.
- 48cdc23: Fewer false positives, found by running on real apps (see docs/real-app-check.md):
  - E6 fires only when StrictMode's double mount repeats a request the first run didn't abort (it used to fire for every mount effect); that pair is no longer also an N1 duplicate.
  - React's own `useSyncExternalStore` / `useImperativeHandle` effects are no longer reported or counted in `useEffect #n`.
  - Effect findings (E1–E8) about hooks called from library code (node_modules) are dropped.
  - E5 ignores listeners on an AbortSignal.
  - E8 only flags a layout effect whose own component got a sync update, not children re-rendered by a parent's update.
  `createDepRules` no longer reports E6 (and has no `observeExecution`).
- c8b2378: Live tools for agents. In browsers with WebMCP (`navigator.modelContext.registerTool`), a running effect-scan registers `effect_scan_get_report`, `effect_scan_get_findings` and `effect_scan_clear` (guarded, unregistered on stop). `effect-scan mcp [url] [--headed]` is a dependency-free stdio MCP server that drives Chromium through Playwright with tools `open_page`, `get_report`, `get_findings`, `run_steps` and `clear`.
- 010bb35: Attribute each request to the component that fired it: the effect running at call time (`via: "effect"`), else the user event in progress (`via: "event"`, with `event`), else the first app frame of the stack (`via: "stack"`, `initiator: "file:line"`). Requests also carry `library` when axios, ky, swr or TanStack is on the stack.
- 1de9350: Trace `fetch` and `XMLHttpRequest` requests into the event store (method, URL, status, duration, error, response size from resource timing). Bodies and headers are never stored, secret-looking query values are redacted. Turn off with `start({ network: false })`.
- 40da973: Network rules: N2 request waterfalls, N4 requests from effects already flagged E1/E2/E3, N5 effects that re-run while their request is still in flight without aborting it, and N8 responses that settle after the component unmounted.
- f947d69: Network rules: N1 duplicate requests, N3 n-plus-one bursts (`/users/:id`), N6 failed or slow (>1s) requests and N7 heavy responses (>500KB), each naming the effect, handler or call site that fired the request.
- 6cd080b: Production safety: `start()` does nothing on a production React build, and turns itself off (restoring fetch, XHR and every patched API) when the first commit comes from a production build with no development renderer next to it. Pass `start({ production: true })` to run anyway, e.g. on a demo site. An error inside effect-scan's own hooks, listeners or patches never reaches the app: effect-scan stops itself and logs a single console notice. `start()` now returns `null` when it did not start.
- 346f74d: "Copy for agent" in the toolbar copies the markdown report to the clipboard; each finding has its own Copy button. Findings now include the effect's source location (`Source: src/file.tsx:12:3`) when known. `findingMarkdown()` is exported.
- 7ac3b91: Effects tab: effects grouped by component with run counts, last reason, changed dependency names and duration, plus each finding's message and fix. Filter by severity or component name. Effects link to their source line (`/__open-in-editor`, supported by Vite). New: `store.getSlots()` (per-effect run totals) and `source` on effect events.
- 15e108b: Inspect mode: press Inspect in the toolbar, hover to highlight the component under the cursor, click to show only that component's effects and findings. Esc exits; the app does not receive the picking click.
- 709c9be: Network tab: every request with its status, time, size, data library and who fired it (effect, user event or call site), plus the findings that mention it. Filter by failed, flagged or component/URL. An effect shows how many requests it fired and links to them; a request links back to its effect. Inspect mode filters the Network tab too.
- 02b4645: Canvas overlay: `start({ ui: true })` outlines a component's DOM nodes each time one of its effects runs, labelled `Component · effect #n · changed deps` and coloured by the worst finding for that effect. `createEngine({ onEffect })` gets each effect event with its fiber.
- e5f8cd8: Timeline tab: effects (dots, coloured by their worst finding) and requests (bars from start to end, red when failed or flagged) on one time axis, one lane per component, over the last 10 seconds or since Clear. Hover for details; inspect mode narrows it to one component.
- 6f72181: Toolbar: `start({ ui: true })` also shows a draggable pill with error / warning / info counts that expands to a panel (Effects, Network, Timeline tabs, pause / resume, clear). Alt+Shift+E toggles it; position is remembered. New entry points: `import "effect-scan/auto"` and `effect-scan/auto.global.js` for a `<script>` tag.

### Patch Changes

- e4ccf96: End-to-end tests: `effect-scan init` on a Vite and a Next.js fixture, then a headless browser confirms the planted bug is reported.
- 5aeb050: Turn the loop breaker on or off at runtime with `setBreaker()` on the loop detector and the engine.
- 1cac857: Error isolation for the UI: an error in the overlay or toolbar now stops all of effect-scan (patched globals restored, UI removed) with the single console notice, instead of only removing that piece. If the overlay or toolbar can't be created, effect-scan doesn't start. The PerformanceObserver callback is guarded too. Tests force errors in the store, its listeners, the overlay, the toolbar, UI creation, the network patch and dependency-name reading.
- f7a0756: GitHub Action (`uses: ninadvyas/effect-scan@v1`): starts the dev server, runs `effect-scan ci`, posts or updates a single pull request comment with the new findings and fails on new findings at or above `fail-on`.
- 3df60a3: Don't trace effect-scan's own source-file and source-map fetches as app requests.
- 2ed4ffe: Lower per-commit overhead: the commit scan only visits subtrees React flagged with firing effects, dependency names are looked up synchronously once known, the event buffer trims in batches, and the rules skip map writes on the common path. A 1000-row list whose effects all fire on each update now costs about 8% extra update time (was about 45% on the bare-component worst case). Benchmark and bundle-size budgets run in CI.
