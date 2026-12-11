# Progress

## Phase 0 — Setup (done)
- [x] 0.1 scaffold monorepo
- [x] 0.2 CI
- [x] 0.3 playground bug zoo
- [x] 0.4 PR template, changesets

## Phase 1 — Effect engine
- [x] 1.1 fired effects + changed dep indices (React 18 + 19)
- [x] 1.2 dependency names
- [x] 1.3 effect body tracking (E4, E7, E8)
- [x] 1.4 loop detection E3 + breaker
- [x] 1.5 missing cleanup E5
- [x] 1.6 E1, E2, E6
- [x] 1.7 store, findings, getReport()

## Phase 2 — Overlay + toolbar
- [x] 2.1 canvas overlay: pulse on effect fire, severity colours
- [x] 2.2 toolbar shell, `effect-scan/auto` + `auto.global.js` entry points
- [x] 2.3 Effects tab: grouped slots, findings + fix, filters, open-in-editor links
- [x] 2.4 inspect mode: hover highlight, click pins Effects tab to the component, Esc exits
- [x] 2.5 Copy for agent (report + per finding, with source line)

## Phase 3 — Network
- [x] 3.1 fetch + XHR patch, resource timing join, privacy defaults
- [x] 3.2 attribution: current effect → current event → stack fallback
- [x] 3.3 rules N1 duplicate, N3 n-plus-one, N6 failed/slow, N7 heavy
- [x] 3.4 rules N2 waterfall, N4 effect-driven-refetch, N5 race, N8 after-unmount
- [x] 3.5 Network tab: requests with attribution + findings, failed/flagged/search filters, effect ↔ request links, inspect filters it
- [x] 3.6 Timeline tab: effects (dots) + requests (bars, red when flagged) per component lane, last 10s or since Clear

## Phase 6 — Library adapters
- [x] 6.1 TanStack Query: `trackQueryClient(queryClient)` from `effect-scan/tanstack-query` labels requests with query key + cause (mount, focus, reconnect, invalidate, refetch, interval, prefetch) and the component; N9 refetch-storm rule
- [x] 6.2 SWR: `effectScanSWR` middleware from `effect-scan/swr` labels requests with the SWR key, cause (mount, focus, reconnect, interval, revalidate) and component
- [x] 6.3 axios / ky: library labelling tested on Chrome/Firefox/Safari/webpack/Turbopack stacks; `trackAxios` / `trackKy` from `effect-scan/http` keep the owner across async interceptors and ky's microtask

## Phase 7 — Hardening
- [x] 7.1 overhead benchmark in CI (`pnpm bench`: 1000 rows with a firing effect each update ≈ 8% overhead, budget 15%; bare worst case ≈ 8–15%, budget 25%) + size budget (`pnpm size`: auto.global.js 33KB gzip, limit 60KB); engine hot path optimised (was 47%); bench retries twice in CI against runner noise
- [x] 7.2 React Compiler compatibility: tests with compiler-style components (`c()` memo cache): effect detection, no E2 on memoized values, dep-name fallback; no runtime change needed
- [x] 7.3 real-app check (`docs/real-app-check.md`): playground, bulletproof-react, TodoMVC, Excalidraw; fixed E6 on every StrictMode mount, React-internal effects (uSES / imperative handle), findings from library hooks, E5 on AbortSignal listeners, E8 on children of a layout-effect update
- [x] 7.4 error isolation: any internal error (engine, store listeners, overlay, toolbar, UI creation, network patch, PerformanceObserver) stops effect-scan, restores patched globals, removes the UI, one console notice, no telemetry; dep-name read failures fall back to `dep #n`

## Phase 8 — Website + launch
- [x] 8.1 website v2: black + lime redesign, live demos on the real engine (E2, E3, E5, N1, N2 with real requests via a demo service worker), toolbar running on the page
- [x] 8.2 docs page (install per framework, rules E1–N9, API, CLI, CI, agents, privacy, limits)
- [x] 8.3 README with demo GIF, rules, comparison table, CLI/CI/agents, adapters
- [ ] 8.4 npm publish 1.0 (prepared: version 1.0.0 + CHANGELOG, release.yml with trusted publishing + provenance; waits on owner: repo public, npm trusted publisher, tag v1.0.0)
- [ ] 8.5 make repo public

## Extra
- [x] Landing page (apps/website, #9), live at https://effect-scan.makerhouse.in (Vercel `effect-scan`, prebuilt deploy: redeploy by hand after website changes)

- [x] npm name `effect-scan` reserved (placeholder, 2026-12-11)

## Phase 4 — Install everywhere
- [x] 4.1 `effect-scan init`: Next app/pages router + Vite, dev-only snippet, `--dry-run`, idempotent
- [x] 4.2 React Router 7, TanStack Start, webpack/CRA, plain HTML
- [x] 4.3 e2e fixtures (Vite, Next app router) in CI: copy, `init`, dev server, Playwright finds the planted bug
- [x] 4.4 prod safety: off on production React (Next dev overlay aware), internal errors stop effect-scan with one notice, real prod-build e2e

## Phase 5 — Agents + CI
- [x] 5.1 `effect-scan report <url>`: Playwright, injected before page scripts, steps file, markdown + JSON
- [x] 5.2 `effect-scan ci`: baseline (`effect-scan-baseline.json`), `--fail-on`, `--update-baseline`, exit 1 only on new findings, `effect-scan-new.md` for PR comments
- [x] 5.3 GitHub Action (`action.yml`, composite): start command, `effect-scan ci`, one updatable PR comment; exercised in the e2e job on the Vite fixture
- [x] 5.4 `effect-scan install` (Claude Code skill, Cursor rule, AGENTS.md section; idempotent) + `apps/website/public/llms.txt`
- [x] 5.5 WebMCP tools in the page (`effect_scan_get_report`, `_get_findings`, `_clear`) + `effect-scan mcp [url]` stdio server (open_page, get_report, get_findings, run_steps, clear)
