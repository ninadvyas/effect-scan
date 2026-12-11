---
"effect-scan": minor
---

`effect-scan ci <url>` runs `report`, compares finding ids with `effect-scan-baseline.json` and exits 1 only when there are new findings at or above `--fail-on` (`error`, `warning` (default) or `info`). `--update-baseline` records the current findings. Besides the full report it writes `effect-scan-new.md` with just the new findings, ready for a PR comment.
