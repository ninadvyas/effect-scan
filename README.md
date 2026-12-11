# effect-scan

See why every React effect runs and which network requests it fires.

Work in progress. See `docs/PLAN.md`.

## Install

```sh
npx effect-scan init
```

Detects Next.js (app or pages router), React Router 7, TanStack Start, Vite, CRA / webpack or a plain `index.html` and adds a dev-only snippet that loads effect-scan before React. `--dry-run` shows the change first.
