---
"effect-scan": minor
---

Fewer false positives, found by running on real apps (see docs/real-app-check.md):
- E6 fires only when StrictMode's double mount repeats a request the first run didn't abort (it used to fire for every mount effect); that pair is no longer also an N1 duplicate.
- React's own `useSyncExternalStore` / `useImperativeHandle` effects are no longer reported or counted in `useEffect #n`.
- Effect findings (E1–E8) about hooks called from library code (node_modules) are dropped.
- E5 ignores listeners on an AbortSignal.
- E8 only flags a layout effect whose own component got a sync update, not children re-rendered by a parent's update.
`createDepRules` no longer reports E6 (and has no `observeExecution`).
