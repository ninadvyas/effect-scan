---
"effect-scan": minor
---

TanStack Query adapter: `trackQueryClient(queryClient)` from `effect-scan/tanstack-query` labels every request with its query key, why it fetched (mount, focus, reconnect, invalidate, refetch, interval, prefetch) and the component that uses the query. New rule N9 refetch-storm: one query key fetched 5 or more times within 2 seconds. `@tanstack/query-core` is an optional peer; effect-scan only reads it structurally.
