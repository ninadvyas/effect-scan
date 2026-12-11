# Real-app check (plan 7.3)

Run on 2026-12-12 with `effect-scan report <url> --steps steps.json` (headless Chromium, `auto.global.js` injected), against the repo's playground and three open-source apps cloned outside the repo. Each app ran its own dev server; steps drive the UI (no reloads between steps, so one report covers the whole session).

| App | Stack | What the steps did |
|---|---|---|
| `apps/playground` (bug zoo) | React 19, Vite | each rule page; clicks / typing where the rule needs re-renders |
| [bulletproof-react](https://github.com/alan2207/bulletproof-react) `apps/react-vite` (commit `9506629`) | React 18.3, Vite, TanStack Query 5, axios, react-router 7, radix, MSW mocks | register, dashboard, discussions, users, back (StrictMode on) |
| [TodoMVC React](https://github.com/tastejs/todomvc/tree/master/examples/react) (HEAD on 2026-12-12) | React 19, webpack 5 dev server, react-router | add 3 todos, toggle, filters, clear completed, toggle all |
| [Excalidraw](https://github.com/excalidraw/excalidraw) `excalidraw-app` (commit `1a5b7f4`) | React 19, Vite, jotai, tunnel-rat, ~1400 effect runs in the session | dark mode on/off, help dialog, main menu, zoom, text tool, select all, delete |

## Results before → after the fixes

| App | Before | After | What's left |
|---|---|---|---|
| playground | every rule page caught, Clean silent; E6 + N1 both fired for StrictMode double fetches | every rule page caught, Clean silent | E6 shows on network pages that fetch on mount without aborting (true: they don't abort) |
| bulletproof-react | 50 findings (49 E6, 1 E8) on one page; 20 (E1 ×12, E2 ×3, E5, E8 ×2, ...) with in-app navigation | **0** | — |
| TodoMVC | 1 (N6) | 1 (N6) | true positive: `todomvc-common` requests `/learn.json`, which 404s |
| Excalidraw | 20 (E8 ×14, E1 ×5, E2) | 11 | all real patterns, see below |

## False positives found and fixed

1. **E6 on every StrictMode mount effect.** E6 fired for any effect StrictMode ran twice: 49 of 50 bulletproof findings, mostly in radix / react-router / devtools components. The plan's definition is "only if it causes real duplicate side effects", so E6 now fires only when the second run repeats a request the first run didn't abort (same effect run, same method + URL). That pair no longer counts as an N1 duplicate too.
2. **React's own effects counted as the component's.** `useSyncExternalStore` (used by TanStack Query, zustand, react-redux, jotai) and `useImperativeHandle` push effects into the component's effect list. With an inline `getSnapshot` they run on every render, so effect-scan reported E1 "no dependency array" and shifted the `useEffect #n` numbering (and dependency names). These effects (`bound subscribeToStore`, `bound updateStoreInstance`, `bound imperativeHandleEffect`) are now skipped, the way React DevTools skips them.
3. **Findings about effects inside library hooks.** radix `useCallbackRef` (no-deps effect by design), TanStack `useMutation`'s `[observer, options]` effect (E2 "options"), react-router's `Link` layout effect (E8): real behaviour, but nothing the app can change. Effect findings (E1–E8) are now dropped when the hook's call site is in `node_modules` (also Vite's `.vite/deps` and Turbopack `node_modules_*` chunks). Read synchronously from the hook call sites, once per component type. Network findings are kept.
4. **E5 for an abort listener on an AbortSignal.** bulletproof's `AuthLayout` calls `navigate()` in an effect; react-router adds an `abort` listener to its own request signal. A listener on an AbortSignal dies with the signal, so it's no longer a missing cleanup.
5. **E8 for children of a component whose layout effect set state.** E8 used to mean "the component re-rendered in the commit right after", which also caught every child re-rendered by a parent's layout-effect update (14 E8s in Excalidraw). It now checks, right after the layout effects ran, whether the component's own fiber got a sync update (React 18 `SyncLane` = 1, React 19 = 2). Simpler too: no deferred re-check, no full fiber walk.

Each has a regression test in `packages/effect-scan/src/false-positives.test.tsx` (fails on the old code) or `network-rules.test.tsx` (E6).

## What's left in Excalidraw (true by the rule, several intentional)

- E1 + E8 `RegionCluster` / `Region.Item`: "after every render: measure what's rendered now" — a deliberate no-deps `useLayoutEffect` that measures and sets state.
- E1 `StaticCanvas` / `InteractiveCanvas`: no-deps effects that redraw the canvas after each (memo-gated) render.
- E1 `LayerUI`: `useToolbarFolding` keeps a ref in sync in a no-deps layout effect.
- E8 `ExcalidrawWrapper` (`useHandleAppTheme` copies the theme into state in a layout effect), `Sidebar`, `Modal` (portal container): layout effects that set state on mount / change.
- **E2 `DiagramToCodePlugin`: a real one.** `AIComponents` passes an inline `generate` function, so the plugin's layout effect re-registers on every render.

Rules can be disabled per app if a pattern is intentional.

## Adapters on a real app

In the bulletproof clone, `trackQueryClient(queryClient)` and `trackAxios(api)` were added (effect-scan linked from the worktree, the tracer injected by `report` as `auto.global.js`, so this also checks the cross-bundle path). Requests then carry the query key and cause: `GET /auth/me` → `["authenticated-user"]`, mount, component `AuthLoader`; `GET /discussions?page=1` → `["discussions",{"page":1}]`, prefetch (from the route loader's `ensureQueryData`).

## Known gaps seen

- Requests sent by TanStack Query / axios with async interceptors have no owner without the adapters (shown as `via: null` with `library: axios`). The adapters fix it.
- A user event on a form is attributed to the nearest component above the target, which can be a library wrapper (`FormProvider` from react-hook-form) rather than the app's form component.
- `report` steps that use `goto` reload the page, so each `goto` starts a fresh scan; drive navigation with clicks to keep one session.
