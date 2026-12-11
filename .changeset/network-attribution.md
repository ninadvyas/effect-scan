---
"effect-scan": minor
---

Attribute each request to the component that fired it: the effect running at call time (`via: "effect"`), else the user event in progress (`via: "event"`, with `event`), else the first app frame of the stack (`via: "stack"`, `initiator: "file:line"`). Requests also carry `library` when axios, ky, swr or TanStack is on the stack.
