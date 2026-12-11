---
"effect-scan": minor
---

Track what each effect does when it runs: time spent, whether it set state (cascading render, or sync re-render for layout effects), whether it returned a cleanup. `getCurrentEffect()` tells which effect body is running.
