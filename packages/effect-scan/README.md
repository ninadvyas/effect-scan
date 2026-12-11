<h1 align="center">effect-scan</h1>

<p align="center"><b>See why every React effect runs, and which requests it fires.</b></p>

<p align="center">
  <a href="https://effect-scan.makerhouse.in">Website</a> ·
  <a href="https://effect-scan.makerhouse.in/docs/">Docs</a> ·
  <a href="https://www.npmjs.com/package/effect-scan">npm</a> ·
  <a href="https://x.com/makerhouse_">X</a>
</p>

![effect-scan running on its own website: an unstable dependency, a loop stopped by the breaker, a duplicate request and a waterfall, all named by component](https://raw.githubusercontent.com/ninadvyas/effect-scan/main/docs/assets/demo.gif)

effect-scan watches your React app while you use it. Every `useEffect` that runs pulses on screen, and the toolbar tells you:

- **which dependency changed**, by name: `filters changed (same content, new object)`, traced to the parent that keeps re-creating it
- **effect loops**, caught after 10 runs and stopped before the tab freezes
- **listeners and intervals** added without a cleanup
- **every request** (fetch / XHR) with the component and the effect or click that sent it, plus duplicates, waterfalls, N+1s, races and responses after unmount

No code changes. Dev builds only. Nothing leaves your machine.

## Install

```sh
npx effect-scan@latest init
```

`init` finds your framework (Next.js app or pages router, Vite, React Router 7, TanStack Start, CRA / webpack, plain HTML) and adds a dev-only snippet. Or add it by hand, before React loads:

```html
<script crossorigin="anonymous" src="//unpkg.com/effect-scan/dist/auto.global.js"></script>
```

```js
// or, first line of your entry file, development only
import "effect-scan/auto";
```

Per-framework snippets: [docs → install](https://effect-scan.makerhouse.in/docs/#install).

## What it checks

| | Rule | When |
|---|---|---|
| E1 | runs-every-render | no dependency array, runs after every render |
| E2 | unstable-dep | a dependency is a new object/array/function with the same content, traced to the parent that creates it |
| E3 | effect-loop | sets state that re-triggers itself, 10+ times in 1s (stopped by the breaker) |
| E4 | cascading-render | sets state on every run: an extra render each time |
| E5 | missing-cleanup | adds a listener, interval or observer and returns no cleanup |
| E6 | strict-mode-double | StrictMode's second mount run repeated a request the first run didn't abort |
| E7 | slow-effect | body takes longer than 16ms |
| E8 | layout-effect-update | `useLayoutEffect` sets state before paint |
| N1 | duplicate-request | same request twice within 1s or while in flight |
| N2 | waterfall | 3+ requests from one component, each waiting on the last |
| N3 | n-plus-one | 5+ requests to the same route pattern in one burst |
| N4 | effect-driven-refetch | a request fired by an effect flagged E1–E3 |
| N5 | race | the effect re-ran before its request finished, with no abort |
| N6 | failed-or-slow | 4xx / 5xx / network error, or slower than 1s |
| N7 | heavy-response | response over 500KB |
| N8 | after-unmount | response arrived after the component unmounted |
| N9 | refetch-storm | the same TanStack Query / SWR key refetched 5+ times in 2s |

Every finding names the component and the effect, shows the evidence, and says how to fix it.

## How it compares

| | effect-scan | React Scan | React Doctor | React DevTools | why-did-you-render / use-what-changed |
|---|---|---|---|---|---|
| Why an effect ran, dependency by name | ✅ | – | – | hook index only | manual, per hook |
| Unstable dep traced to the parent | ✅ | – | static guess | – | – |
| Effect loops caught and stopped | ✅ | – | – | – | – |
| Requests linked to component + effect | ✅ | – | – | – | – |
| Renders and render cost | – | ✅ | – | ✅ | ✅ |
| Static code checks | – | – | ✅ | – | – |
| Report for agents + CI | ✅ | – | ✅ | – | – |

They answer different questions and work fine side by side.

## For your coding agent and CI

```sh
npx effect-scan report http://localhost:3000            # effect-scan-report.md + .json
npx effect-scan report http://localhost:3000 --steps steps.json
npx effect-scan ci http://localhost:3000                # exit 1 on new findings vs the baseline
npx effect-scan install                                 # skill for Claude Code, Cursor, Codex
npx effect-scan mcp http://localhost:3000               # MCP server with live tools
```

`report`, `ci` and `mcp` use Playwright (`npm i -D playwright`) and inject effect-scan before the page loads, so the app doesn't have to install it. In the browser, the toolbar's **Copy for agent** puts the same markdown on your clipboard.

GitHub Action, one comment per PR with only the new findings:

```yaml
on: pull_request
permissions: { contents: read, pull-requests: write }
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24 }
      - run: npm ci
      - uses: ninadvyas/effect-scan@v1
        with:
          url: http://localhost:3000
          start: npm run dev
```

## Libraries

```ts
import { trackQueryClient } from "effect-scan/tanstack-query";
trackQueryClient(queryClient);              // label requests with the query key and refetch cause

import { effectScanSWR } from "effect-scan/swr";
<SWRConfig value={{ use: [effectScanSWR] }}>   // label requests with the SWR key

import { trackAxios, trackKy } from "effect-scan/http";
export const api = trackAxios(axios.create());  // keep effect attribution across axios's async hop
```

## API

```ts
import { start } from "effect-scan";

start({ ui: true, breaker: true, network: true, slowMs: 16, log: false });

window.__EFFECT_SCAN__.getReport();   // { summary, findings, events }
window.__EFFECT_SCAN__.getMarkdown();
```

## How it works

effect-scan hooks into React's commit through [bippy](https://github.com/aidenybai/bippy), reads each fiber's effect list, compares dependencies with the previous render, and wraps the effect bodies that run so it can time them and see what they do (state updates, listeners, requests). Dependency names come from your dev build's source maps. `fetch` and `XMLHttpRequest` are patched to attribute requests to the effect or user event that sent them. It does nothing on production React builds.

React 18 and 19. Request and response bodies and headers are never stored.

## Contributing

See [CONTRIBUTING.md](https://github.com/ninadvyas/effect-scan/blob/main/CONTRIBUTING.md). The playground in `apps/playground` has one page per rule.

## License

MIT. Made by [Maker House](https://makerhouse.in) · [effectscan@makerhouse.in](mailto:effectscan@makerhouse.in) · [@makerhouse_](https://x.com/makerhouse_)
