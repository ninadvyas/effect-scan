---
"effect-scan": minor
---

Network rules: N2 request waterfalls, N4 requests from effects already flagged E1/E2/E3, N5 effects that re-run while their request is still in flight without aborting it, and N8 responses that settle after the component unmounted.
