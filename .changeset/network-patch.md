---
"effect-scan": minor
---

Trace `fetch` and `XMLHttpRequest` requests into the event store (method, URL, status, duration, error, response size from resource timing). Bodies and headers are never stored, secret-looking query values are redacted. Turn off with `start({ network: false })`.
