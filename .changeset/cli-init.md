---
"effect-scan": minor
---

New `effect-scan` CLI with `init`: detects Next.js (app or pages router) or Vite and adds a dev-only snippet that loads effect-scan before React. Next gets a `next/script` with `strategy="beforeInteractive"` gated on `NODE_ENV === "development"`; Vite gets an `import.meta.env.DEV` module script in `index.html` and effect-scan in devDependencies. `--dry-run` prints the diff, a second run changes nothing, and files it can't edit safely get printed instructions instead.
