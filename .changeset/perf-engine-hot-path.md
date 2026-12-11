---
"effect-scan": patch
---

Lower per-commit overhead: the commit scan only visits subtrees React flagged with firing effects, dependency names are looked up synchronously once known, the event buffer trims in batches, and the rules skip map writes on the common path. A 1000-row list whose effects all fire on each update now costs about 8% extra update time (was about 45% on the bare-component worst case). Benchmark and bundle-size budgets run in CI.
