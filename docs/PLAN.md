# effect-scan — full plan (draft for approval)

Date: 2026-12-11 · Status: **approved 2026-12-11** · Research: `DEVTOOL-IDEAS-2026-12-11.md`

## 1. What it is

A free, open-source dev tool for React. Drop one script in, and it shows live:

- **Effects:** every `useEffect` / `useLayoutEffect` that runs, how often, **which dependency changed (by name)**, loops, missing cleanups.
- **Network:** every request (fetch / XHR), **which component fired it** (and which effect or click), duplicates, chains, races, failures.
- **The link between them:** "`SearchResults` effect ran because `filters` is a new object each render → fired `GET /api/search` 4× → 3 were wasted."
- **For agents and CI:** one command writes a report your coding agent can fix from; CI fails a PR that adds new problems.

One package, one repo, two tabs (Effects, Network). Dev only, never in production.

### Not in scope (other tools cover it)
| Thing | Who covers it |
|---|---|
| Render performance / re-render highlighting | react-scan |
| Static code lint | react-doctor, eslint-plugin-react-hooks |
| Server-side fetches (RSC, route handlers) | later idea, not v1 |
| Production monitoring | Sentry etc. |
| React Native | maybe after v1 |

## 2. Users and the problems we solve

| # | Problem (real, from surveys / blogs) | What effect-scan shows |
|---|---|---|
| P1 | "Why did this effect run?" (#1 React pain, ~37%) | Dep diff with names: `filters: {…} → {…} (same content, new object)` |
| P2 | Effect loops freeze the tab | Loop chain + optional breaker that pauses the effect before the tab dies |
| P3 | Same request fired 2–4× | Duplicate group with each caller component + source line |
| P4 | Slow pages from request chains | Waterfall chain `Page → Posts → Comments` with wasted ms |
| P5 | Stale data from races (old response wins) | "effect re-ran before previous request finished, no abort" |
| P6 | Leaks: listener / interval with no cleanup | "effect added 2 listeners, returned no cleanup" |
| P7 | StrictMode double-run confusion | Labels dev double-run as expected vs a real bug |
| P8 | Agent-written code nobody checked | `npx effect-scan report` → markdown for the agent; CI gate |

## 3. Detection rules (v1)

Effects
| id | rule | trigger |
|---|---|---|
| E1 | runs-every-render | effect fires on ≥90% of its component's renders (min 10) |
| E2 | unstable-dep | dep changed by reference but deep-equal → name it, trace prop back to the parent that creates it |
| E3 | effect-loop | effect → setState → commit → same effect, ≥10 cycles in 1s |
| E4 | cascading-render | effect sets state synchronously every run → extra render each time ("you might not need an effect") |
| E5 | missing-cleanup | effect registered listener / interval / timeout / subscription and returned no cleanup |
| E6 | strict-mode-double | dev mount→unmount→mount; flagged only if it causes real duplicate side effects (fetch without abort) |
| E7 | slow-effect | effect body > 16ms |
| E8 | layout-effect-update | `useLayoutEffect` sets state → sync re-render before paint |

Network
| id | rule | trigger |
|---|---|---|
| N1 | duplicate-request | same method + url + body within 1s (or overlapping) |
| N2 | waterfall | ≥3 sequential requests where each starts after the previous one finishes and from its result, ≥300ms saveable |
| N3 | n-plus-one | ≥5 requests to the same route pattern (`/users/:id`) in one burst |
| N4 | effect-driven-refetch | request fired by an effect flagged E1/E2/E3 |
| N5 | race | effect re-ran before its previous request finished and no AbortController → stale response risk |
| N6 | failed / slow | 4xx/5xx/network error, or > 1s, with the source component |
| N7 | heavy-response | transfer size > 500KB |
| N8 | after-unmount | response handled after the component unmounted |

Every finding has: rule id, severity, component, source file:line, evidence (counts, values, timing), and a one-line fix hint.

## 4. How it works (technical)

All runtime code runs in the page, dev builds only.

1. **Hook into React** with `bippy` (MIT, from the react-scan / react-grab author, used by both). `instrument({ onCommitFiberRoot })`.
2. **Which effects fired:** on each commit walk rendered fibers → hook list `fiber.memoizedState` → effect objects; `tag & HasEffect` = will fire. Compare `deps[i]` with the previous fiber's deps (`Object.is`) → changed indices. Works on React 18 and 19 (effect object shape checked per version).
3. **Dependency names:** React's renderer exposes its hooks dispatcher (`renderer.currentDispatcherRef`, the same one React DevTools uses). Wrap `useEffect` / `useLayoutEffect` once per component type + hook index to capture the call site (stack) → source map (`bippy/source`) → read the original source → bracket-match the deps array → names like `[filters, userId]`. Cached, so the cost is paid once per component. Fallback if anything fails: `dep #2`. **This is the riskiest piece → spike first (Phase 1, PR 1.2).**
4. **Effect body tracking:** at commit time wrap `effect.create` of fired effects. The wrapper sets "current effect" while the body runs → measures time, sees setState (cascades / loops), sees listeners / timers registered (cleanup check), and attributes fetches.
5. **Network:** patch `fetch` and `XMLHttpRequest` (load before the app, same as react-scan). Attribution, in order: current effect (sync) → current user event (capture listeners on document map the target element → component) → stack trace's first user frame (symbolicated). Join `PerformanceResourceTiming` for size and timing. Request bodies are hashed, never stored by default.
6. **Store:** ring buffer of events (effects, commits, requests) + rule engine → findings. Public API: `window.__EFFECT_SCAN__.getReport()`.
7. **UI:** shadow-DOM toolbar (Preact, small) + canvas overlay that pulses components when effects fire (colour by severity). Tabs: Effects, Network, Timeline. Inspect mode: click a component → its effects and requests. "Copy for agent" button (markdown to clipboard, like react-grab).
8. **Safety:** never throws into the host app (every hook wrapped in try/catch, self-disables on internal error); no-op on production React builds; overhead budget enforced by benchmark.

Known limits (documented, not hidden): requests fired after an `await` inside an effect fall back to stack attribution; library-scheduled requests (TanStack Query, SWR) need adapters (Phase 6).

## 5. Delivery surfaces

| Surface | Command / usage |
|---|---|
| Script tag | `<script src="//unpkg.com/effect-scan/dist/auto.global.js">` |
| Import | `import "effect-scan/auto"` (dev only) |
| Setup CLI | `npx effect-scan init` — detects Next (app/pages), Vite, React Router 7, TanStack Start, webpack; inserts dev-only snippet |
| Agent report | `npx effect-scan report http://localhost:3000` — Playwright loads page, optional steps file, writes `effect-scan-report.md` + `.json` |
| CI | `npx effect-scan ci` — thresholds + baseline, exit code, GitHub Action posts PR comment |
| Agent skill | `npx effect-scan install` — Claude Code / Cursor / Codex skill + llms.txt |
| Live agent tools | registers tools for Chrome DevTools MCP (same mechanism as React's `react-devtools-cdt-mcp`) |
| Website | docs + interactive "bug zoo" demo + llms.txt |

## 6. Repo, stack, workflow

- **Location:** `~/Documents/effect-scan` (not inside `project:prs`: the `:` in that path breaks every npm/pnpm script).
- **GitHub:** `ninadvyas/effect-scan`, **private** until launch. Repo-local identity + credential helper (same setup as tactile / ledgermatch); global gh account untouched.
- **Stack:** TypeScript strict · pnpm workspaces · tsdown build · Vitest (engine tests with real react-dom 18 + 19) · Playwright (e2e on playgrounds) · Biome (lint + format) · size-limit · changesets (changelog + versions) · MIT license.
- **Layout:**
  ```
  effect-scan/
    packages/effect-scan/     runtime + UI + CLI (one npm package, several entry points)
    apps/playground/          Vite + React 19 "bug zoo": one page per rule (E1–E8, N1–N8)
    apps/next-playground/     Next.js 16 app/pages fixtures for e2e
    apps/website/             docs + demo (Phase 8)
    docs/PLAN.md, docs/decisions.md, docs/progress.md
  ```
- **CI (GitHub Actions):** lint, typecheck, unit tests (React 18 + 19 matrix), e2e, bundle size. Private repos get 2,000 free Action minutes/month; keep jobs lean.
- **PR rule:** every feature or fix = its own branch + PR (`feat/…`, `fix/…`, `chore/…`), conventional-commit title, template (what / why / how tested / screenshot), changeset, CI green, then squash-merge. Nothing goes straight to `main` except the first scaffold commit. The PR list = the full record.
- GitHub Free can't enforce branch protection on private repos → enforced by habit, not settings, until the repo goes public.
- No AI attribution anywhere (commits, PRs, code).

## 7. Phases and PRs

Each line = one PR. Each phase ends with a short demo note in `docs/progress.md`.

**Phase 0 — Setup (4 PRs)**
- 0.1 scaffold monorepo, TS, Biome, MIT, README stub, `docs/PLAN.md` (this file)
- 0.2 CI: lint, typecheck, test, size
- 0.3 playground "bug zoo" with one page per rule (E1–E8, N1–N8) — the ground truth for every later PR
- 0.4 PR template, changesets, contributing notes

**Phase 1 — Effect engine, no UI (7 PRs)**
- 1.1 bippy instrumentation: detect fired effects + changed dep indices (React 18 + 19 tests)
- 1.2 spike → feature: dep names via dispatcher call-site + source map + bracket match; fallback to index
- 1.3 wrap `effect.create`: duration, setState detection, cascade (E4, E7, E8)
- 1.4 loop detection E3 + opt-in breaker
- 1.5 missing-cleanup E5 (listeners, intervals, timeouts, observers)
- 1.6 runs-every-render E1, unstable-dep E2 with parent tracing, StrictMode classification E6
- 1.7 event store, findings model, `getReport()`, console log mode

**Phase 2 — Overlay + toolbar (5 PRs)**
- 2.1 canvas overlay: pulse on effect fire, severity colours
- 2.2 toolbar shell (shadow DOM, drag, collapse, remember position)
- 2.3 Effects tab: list, filters, dep diff view, source links (open in editor)
- 2.4 inspect mode: click component → its effects
- 2.5 "Copy for agent" markdown

**Phase 3 — Network (6 PRs)**
- 3.1 fetch + XHR patch, PerformanceResourceTiming join, privacy defaults (no bodies, redacted auth headers)
- 3.2 attribution: current effect → current event → stack fallback
- 3.3 rules N1 duplicate, N3 n-plus-one, N6 failed/slow, N7 heavy
- 3.4 rules N2 waterfall, N5 race, N8 after-unmount
- 3.5 Network tab + effect↔request linking (N4)
- 3.6 Timeline tab (effects + requests on one time axis)

**Phase 4 — Install everywhere (4 PRs)**
- 4.1 `init` CLI: framework detection + dev-only snippet insertion (Vite, Next app/pages)
- 4.2 React Router 7, TanStack Start, webpack/CRA, plain HTML
- 4.3 e2e fixtures per framework in CI
- 4.4 prod-safety tests: no-op on prod build, never throws into host app

**Phase 5 — Agents + CI (5 PRs)**
- 5.1 `report <url>`: Playwright run, steps file, markdown + JSON output
- 5.2 `ci`: thresholds, baseline file, exit codes
- 5.3 GitHub Action: PR comment with new findings only
- 5.4 `install`: agent skill (Claude Code, Cursor, Codex) + llms.txt
- 5.5 Chrome DevTools MCP tool registration (live queries by agents)

**Phase 6 — Library adapters (3 PRs)**
- 6.1 TanStack Query (query key → components, refetch causes)
- 6.2 SWR
- 6.3 axios / ky labelling (they use fetch/XHR underneath)

**Phase 7 — Hardening (4 PRs)**
- 7.1 overhead benchmark (big tree, 1k components) + budget in CI (target < 10% commit time, < 60KB gzip)
- 7.2 React Compiler compatibility (memo cache fibers)
- 7.3 real-app test run on 3 open-source React apps → false-positive fixes
- 7.4 error isolation + self-disable with a local crash notice (no telemetry)

**Phase 8 — Website + launch (5 PRs + launch steps)**
- 8.1 website: landing + live bug-zoo demo (Vercel)
- 8.2 docs: install per framework, rules reference (E1–N8), API, CLI
- 8.3 README with GIF/video, comparison table (react-scan / react-doctor / effect-scan)
- 8.4 npm publish 1.0 (provenance), release workflow
- 8.5 make repo public
- Launch (owner-approved, not automated): X post + video, Show HN, r/reactjs, React newsletter pitches

Total ≈ 43 PRs. Rough effort: Phases 0–3 ≈ 3–4 weeks of sessions, Phases 4–8 ≈ 3–4 more. Usable private v0.1 at end of Phase 2 (effects), v0.5 at end of Phase 3 (effects + network).

## 8. Definition of done (v1.0)
- Every rule E1–E8, N1–N8 caught on its bug-zoo page (e2e proves it) and silent on a "clean" page.
- Works on React 18.3 and 19.x; Next 15/16, Vite, React Router 7.
- Never crashes the host app; zero effect in production builds.
- `report` and `ci` produce stable markdown/JSON; agent skill installs in one command.
- Docs + demo site live; npm 1.0 published; repo public.

## 9. Risks
| Risk | Mitigation |
|---|---|
| React internals change | depend on bippy (tracks versions); version-gated readers; CI matrix 18 + 19 + canary job |
| Dep-name capture fragile | spike first; index fallback; optional Babel/SWC plugin later |
| Overhead on big apps | lazy name capture, ring buffer, sampling switch, CI benchmark |
| Async attribution gaps | stack fallback + clear "confidence" label; adapters for query libs |
| Million / React team ships the same | move fast; private v0.5 by Phase 3; differentiate on effect↔network link |
| False positives annoy users | bug zoo + 3 real apps in Phase 7; every rule has a disable switch |

## 10. Decisions needed from owner
1. Repo location `~/Documents/effect-scan` (not inside project:prs — Node breaks on `:`)?
2. OK to create private `ninadvyas/effect-scan` and set the ninadvyas repo-local credential helper (uses `gh auth token -u ninadvyas` inside the helper only)?
3. PR merging: I squash-merge after CI is green (you can review any time) — or you approve each PR?
4. npm name: reserve `effect-scan` now with a placeholder, or wait until launch?
