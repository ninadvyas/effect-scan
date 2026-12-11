import { RULES as RULE_INFO, type RuleId } from "effect-scan";
import { Footer, Nav } from "./chrome";

const TRIGGER: Record<RuleId, string> = {
	E1: "An effect with no dependency array runs on every render (3+ times).",
	E2: "A dependency changes identity but not content (object, array or function). Traced to the parent that creates it.",
	E3: "An effect sets state, re-renders and runs again 10+ times in 1s. The breaker stops it.",
	E4: "A passive effect sets state on 3 runs in a row: an extra render every time.",
	E5: "An effect adds a listener, interval or observer and returns no cleanup.",
	E6: "In development StrictMode mounts effects twice. Flagged only when the second run repeats a request the first run didn't abort.",
	E7: "An effect body takes longer than 16ms.",
	E8: "useLayoutEffect sets state, forcing a sync re-render before paint.",
	N1: "Same method, URL and body requested twice within 1s, or while the first is in flight.",
	N2: "3+ requests from the same component, each starting after the previous one ends.",
	N3: "5+ requests to the same route pattern (/users/:id) in one burst.",
	N4: "A request fired by an effect that already has an E1, E2 or E3 finding.",
	N5: "An effect re-ran while its previous request was still in flight, without aborting it.",
	N6: "A 4xx/5xx or network error, or a request slower than 1s.",
	N7: "A response larger than 500KB.",
	N8: "A response that arrived after the component that asked for it unmounted.",
	N9: "The same TanStack Query or SWR key refetched 5+ times in 2s (needs the adapter).",
};

const SECTIONS = [
	["install", "Install"],
	["toolbar", "Toolbar"],
	["rules", "Rules"],
	["api", "API"],
	["cli", "CLI"],
	["ci", "CI"],
	["agents", "Agents"],
	["privacy", "Privacy"],
	["limits", "Limits"],
] as const;

export function Docs() {
	return (
		<>
			<div className="wrap" style={{ maxWidth: 980 }}>
				<Nav />
			</div>
			<div className="docs">
				<aside>
					{SECTIONS.map(([id, label]) => (
						<a key={id} href={`#${id}`}>
							{label}
						</a>
					))}
				</aside>
				<article>
					<h1>Docs</h1>
					<p>
						effect-scan watches your React app while it runs and tells you why
						each effect ran, what it did, and which requests it fired. It runs
						in development only and never sends data anywhere.
					</p>

					<h2 id="install">Install</h2>
					<p>
						The quickest way: let the CLI find your framework and add a dev-only
						snippet.
					</p>
					<pre>npx effect-scan@latest init</pre>
					<p>Or add it yourself. It has to load before React.</p>
					<h3>Script tag (any app)</h3>
					<pre>{`<script crossorigin="anonymous" src="//unpkg.com/effect-scan/dist/auto.global.js"></script>`}</pre>
					<h3>Next.js (app router)</h3>
					<pre>{`// app/layout.tsx
import Script from "next/script";

export default function RootLayout({ children }) {
  return (
    <html>
      <head>
        {process.env.NODE_ENV === "development" && (
          <Script
            src="//unpkg.com/effect-scan/dist/auto.global.js"
            crossOrigin="anonymous"
            strategy="beforeInteractive"
          />
        )}
      </head>
      <body>{children}</body>
    </html>
  );
}`}</pre>
					<h3>Next.js (pages router)</h3>
					<p>
						Same <code>Script</code> inside <code>&lt;Head&gt;</code> in{" "}
						<code>pages/_document.tsx</code>.
					</p>
					<h3>Vite</h3>
					<pre>{`<!-- index.html, first thing in <head> -->
<script type="module">
  if (import.meta.env.DEV) import("effect-scan/auto");
</script>`}</pre>
					<h3>React Router 7 and TanStack Start</h3>
					<pre>{`// app/root.tsx (React Router) or src/routes/__root.tsx (TanStack Start), inside <head>
{import.meta.env.DEV && (
  <script
    src="//unpkg.com/effect-scan/dist/auto.global.js"
    crossOrigin="anonymous"
  />
)}`}</pre>
					<h3>Create React App, webpack, plain HTML</h3>
					<p>
						Use the script tag above in <code>public/index.html</code>. A plain
						HTML file can't tell dev from production, so remove it before
						deploying (effect-scan does nothing on production React builds, but
						the file still downloads).
					</p>
					<h3>npm import</h3>
					<pre>{`npm i -D effect-scan

// first line of your entry file, before react-dom, dev builds only
import "effect-scan/auto";`}</pre>

					<h2 id="toolbar">Toolbar</h2>
					<p>
						Effects pulse on the page as they run (lime when fine, amber or red
						when a rule fired). The toolbar in the corner shows counts; open it
						for the Effects, Network and Timeline tabs. Inspect mode lets you
						click a component to see only its effects and requests. “Copy for
						agent” puts a markdown report on your clipboard.
					</p>

					<h2 id="rules">Rules</h2>
					<table>
						<thead>
							<tr>
								<th>Rule</th>
								<th>When</th>
								<th>Fix</th>
							</tr>
						</thead>
						<tbody>
							{(Object.keys(TRIGGER) as RuleId[]).map((id) => (
								<tr key={id}>
									<td>
										<code>{id}</code>
										<br />
										{RULE_INFO[id].name}
										<br />
										<span className="muted small">
											{RULE_INFO[id].severity}
										</span>
									</td>
									<td>{TRIGGER[id]}</td>
									<td>{RULE_INFO[id].fix}</td>
								</tr>
							))}
						</tbody>
					</table>

					<h2 id="api">API</h2>
					<pre>{`import { start } from "effect-scan";

start({
  ui: true,        // overlay + toolbar
  breaker: true,   // stop effect loops (E3)
  network: true,   // trace fetch / XHR
  slowMs: 16,      // E7 threshold
  log: false,      // print new findings to the console
});

// anywhere, e.g. from an agent or a test
window.__EFFECT_SCAN__.getReport();   // { summary, findings, events }
window.__EFFECT_SCAN__.getMarkdown(); // the same, as markdown
window.__EFFECT_SCAN__.clear();

// start() returns null on production React builds; pass production: true to force it on.`}</pre>
					<p>
						Each finding has a rule id, severity, component, effect position, a
						message, evidence (counts, timings, dependency names) and a fix
						hint. Lower-level pieces (<code>scanEffects</code>,{" "}
						<code>createLoopDetector</code>, <code>traceRequests</code>,{" "}
						<code>getDepNames</code>) are exported too.
					</p>

					<h2 id="cli">CLI</h2>
					<pre>{`effect-scan init [--dry-run] [--no-install]
effect-scan report <url> [--steps steps.json] [--wait 1000] [--out dir] [--headed]
effect-scan ci <url> [--baseline effect-scan-baseline.json] [--fail-on error|warning|info] [--update-baseline]
effect-scan install [--agent claude|cursor|codex|all]
effect-scan mcp [url] [--headed]`}</pre>
					<p>
						<code>report</code>, <code>ci</code> and <code>mcp</code> drive a
						real browser with Playwright (<code>npm i -D playwright</code>).
						effect-scan is injected before the page loads, so they work even if
						the app doesn't install it. <code>report</code> writes{" "}
						<code>effect-scan-report.md</code> and <code>.json</code>.
					</p>
					<h3>Steps file</h3>
					<pre>{`[
  { "click": "text=Search" },
  { "fill": "input[name=q]", "value": "react" },
  { "press": "Enter" },
  { "wait": 500 },
  { "goto": "/cart" }
]`}</pre>
					<h2 id="ci">CI</h2>
					<pre>{`# .github/workflows/effect-scan.yml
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
          # optional: steps, wait, fail-on, baseline, working-directory`}</pre>
					<p>
						The action runs <code>effect-scan ci</code>, compares findings with{" "}
						<code>effect-scan-baseline.json</code>, keeps one PR comment up to
						date with the new ones, and fails only on new problems at or above{" "}
						<code>fail-on</code> (default warning). Run{" "}
						<code>npx effect-scan ci &lt;url&gt; --update-baseline</code> to
						accept the current state.
					</p>

					<h2 id="agents">Agents</h2>
					<p>
						<code>npx effect-scan install</code> adds a skill so your coding
						agent knows to run effect-scan after touching effects or data
						fetching. Live tools are available through{" "}
						<code>npx effect-scan mcp</code> and, in browsers that support it,
						WebMCP (tools <code>effect_scan_get_report</code>,{" "}
						<code>effect_scan_get_findings</code>,{" "}
						<code>effect_scan_clear</code>). The MCP server exposes{" "}
						<code>open_page</code>, <code>get_report</code>,{" "}
						<code>get_findings</code>, <code>run_steps</code> and{" "}
						<code>clear</code>. There is also an{" "}
						<a href="/llms.txt">llms.txt</a>.
					</p>

					<h2 id="privacy">Privacy</h2>
					<p>
						Nothing leaves your machine. Request and response bodies and headers
						are never stored; query values that look like secrets are redacted.
						The runtime does nothing on production React builds.
					</p>

					<h2 id="limits">Limits</h2>
					<ul>
						<li>
							A request made after an <code>await</code> inside an effect loses
							its effect link and falls back to the call site.
						</li>
						<li>
							Dependency names need source maps (on by default in dev). Without
							them you get positions like <code>dep #2</code>.
						</li>
						<li>
							Requests scheduled by query libraries are labelled by library;
							adapters for TanStack Query and SWR add the query key.
						</li>
					</ul>
				</article>
			</div>
			<Footer />
		</>
	);
}
