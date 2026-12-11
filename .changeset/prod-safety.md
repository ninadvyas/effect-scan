---
"effect-scan": minor
---

Production safety: `start()` does nothing on a production React build, and turns itself off (restoring fetch, XHR and every patched API) when the first commit comes from a production build with no development renderer next to it. Pass `start({ production: true })` to run anyway, e.g. on a demo site. An error inside effect-scan's own hooks, listeners or patches never reaches the app: effect-scan stops itself and logs a single console notice. `start()` now returns `null` when it did not start.
