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
- [ ] 2.4 inspect mode
- [ ] 2.5 Copy for agent

## Phase 3 — Network
- [x] 3.1 fetch + XHR patch, resource timing join, privacy defaults
- [x] 3.2 attribution: current effect → current event → stack fallback
- [x] 3.3 rules N1 duplicate, N3 n-plus-one, N6 failed/slow, N7 heavy
- [x] 3.4 rules N2 waterfall, N4 effect-driven-refetch, N5 race, N8 after-unmount

## Extra
- [x] Landing page (apps/website, #9), live at https://effect-scan.makerhouse.in (Vercel `effect-scan`, prebuilt deploy: redeploy by hand after website changes)

- [x] npm name `effect-scan` reserved (placeholder, 2026-12-11)

## Phase 4 — Install everywhere
- [x] 4.1 `effect-scan init`: Next app/pages router + Vite, dev-only snippet, `--dry-run`, idempotent
- [ ] 4.2 React Router 7, TanStack Start, webpack/CRA, plain HTML
- [ ] 4.3 e2e fixtures per framework in CI
- [ ] 4.4 prod-safety tests
