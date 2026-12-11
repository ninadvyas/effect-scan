---
"effect-scan": patch
---

Error isolation for the UI: an error in the overlay or toolbar now stops all of effect-scan (patched globals restored, UI removed) with the single console notice, instead of only removing that piece. If the overlay or toolbar can't be created, effect-scan doesn't start. The PerformanceObserver callback is guarded too. Tests force errors in the store, its listeners, the overlay, the toolbar, UI creation, the network patch and dependency-name reading.
