---
"effect-scan": minor
---

axios and ky: library labelling now also reads Turbopack chunk names, and is covered by tests on real Chrome, Firefox, Safari and webpack stacks. New `trackAxios(instance)` and `trackKy(instance)` from `effect-scan/http` return a wrapped client that remembers the calling effect, event and call site at call time, so requests sent after an async axios interceptor or ky's microtask keep their owner.
