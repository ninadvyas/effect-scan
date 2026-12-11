---
"effect-scan": minor
---

SWR adapter: add `effectScanSWR` from `effect-scan/swr` to `<SWRConfig value={{ use: [effectScanSWR] }}>` and every SWR request is labelled with its key, why SWR fetched (mount, focus, reconnect, interval, revalidate) and the component using it. Refetch storms of one key show up as N9. `swr` is an optional peer.
