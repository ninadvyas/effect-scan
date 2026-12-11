# e2e fixtures

Tiny apps with one planted bug each. `packages/effect-scan/e2e/init.e2e.ts` copies one to `.tmp-<name>`, runs `effect-scan init`, starts its dev server and checks that `window.__EFFECT_SCAN__` reports the bug. Run with `pnpm e2e` (needs `pnpm build` and `pnpm --filter effect-scan exec playwright install chromium`).
