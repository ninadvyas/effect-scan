import { type ReactNode, useState } from "react";
import { LoopDemo, NetworkDemo, UnstableDemo } from "./demos";
import { RULES } from "./rules";

export const GITHUB = "https://github.com/ninadvyas/effect-scan";
export const X = "https://x.com/makerhouse_";
export const EMAIL = "effectscan@makerhouse.in";

const INSTALL: { tab: string; code: string; note: string }[] = [
	{
		tab: "CLI",
		code: "npx effect-scan@latest init",
		note: "Finds your framework and adds a dev-only snippet. Nothing ships to production.",
	},
	{
		tab: "Script tag",
		code: '<script crossorigin="anonymous" src="//unpkg.com/effect-scan/dist/auto.global.js"></script>',
		note: "Put it first in <head>, before your app's scripts.",
	},
	{
		tab: "Next.js (app)",
		code: `// app/layout.tsx
import Script from "next/script";

<head>
  {process.env.NODE_ENV === "development" && (
    <Script
      src="//unpkg.com/effect-scan/dist/auto.global.js"
      crossOrigin="anonymous"
      strategy="beforeInteractive"
    />
  )}
</head>`,
		note: "Same snippet works in pages/_document.tsx for the pages router.",
	},
	{
		tab: "Vite",
		code: `<!-- index.html, first thing in <head> -->
<script type="module">
  if (import.meta.env.DEV) await import("effect-scan/auto");
</script>`,
		note: "npm i -D effect-scan first. Vite drops the import from production builds.",
	},
	{
		tab: "npm",
		code: `npm i -D effect-scan

// first line of your entry file, before react-dom
import "effect-scan/auto";`,
		note: "Only import it in development builds.",
	},
];

export function Copy({
	text,
	label = "copy",
}: {
	text: string;
	label?: string;
}) {
	const [done, setDone] = useState(false);
	return (
		<button
			type="button"
			className="copy"
			onClick={() => {
				navigator.clipboard?.writeText(text).then(() => {
					setDone(true);
					setTimeout(() => setDone(false), 1200);
				});
			}}
		>
			{done ? "copied" : label}
		</button>
	);
}

function Install() {
	const [i, setI] = useState(0);
	const item = INSTALL[i] ?? INSTALL[0];
	if (!item) return null;
	return (
		<div className="install">
			<div className="tabs" role="tablist">
				{INSTALL.map((t, n) => (
					<button
						key={t.tab}
						type="button"
						role="tab"
						aria-selected={n === i}
						onClick={() => setI(n)}
					>
						{t.tab}
					</button>
				))}
			</div>
			<div className="install-body">
				<pre>{item.code}</pre>
				<Copy text={item.code} />
			</div>
			<p className="install-note">{item.note}</p>
		</div>
	);
}

export function Window({
	url,
	children,
}: {
	url: string;
	children: ReactNode;
}) {
	return (
		<div className="window">
			<div className="chrome">
				<i />
				<i />
				<i />
				<span>{url}</span>
			</div>
			{children}
		</div>
	);
}

export function Nav() {
	return (
		<header className="nav">
			<a className="brand" href="/">
				<span className="mark" aria-hidden /> effect-scan
			</a>
			<nav>
				<a href="/docs/">Docs</a>
				<a href={GITHUB}>GitHub</a>
				<a href={X}>X</a>
			</nav>
		</header>
	);
}

export function Footer() {
	return (
		<footer>
			<div className="wrap">
				<div className="foot">
					<div>
						<a className="brand" href="/">
							<span className="mark" aria-hidden /> effect-scan
						</a>
						<p>See why every React effect runs, and what it fetched.</p>
					</div>
					<div>
						<h4>Project</h4>
						<ul>
							<li>
								<a href="/docs/">Docs</a>
							</li>
							<li>
								<a href="/docs/#rules">Rules</a>
							</li>
							<li>
								<a href={GITHUB}>GitHub</a>
							</li>
							<li>
								<a href="https://www.npmjs.com/package/effect-scan">npm</a>
							</li>
						</ul>
					</div>
					<div>
						<h4>Contact</h4>
						<ul>
							<li>
								<a href={`mailto:${EMAIL}`}>{EMAIL}</a>
							</li>
							<li>
								<a href={X}>X @makerhouse_</a>
							</li>
							<li>
								<a href="https://makerhouse.in">makerhouse.in</a>
							</li>
						</ul>
					</div>
				</div>
				<div className="legal">
					<span>
						Made by <a href="https://makerhouse.in">Maker House</a>
					</span>
					<span>MIT license · © 2026</span>
				</div>
			</div>
			<div className="giant" aria-hidden>
				effect-scan
			</div>
		</footer>
	);
}

const REPORT = (
	<>
		<b>$ npx effect-scan report http://localhost:3000</b>
		{"\n\n"}
		<span className="ok">✓</span>
		{" loaded page, clicked through 3 steps\n"}
		<span className="ok">✓</span>
		{" wrote effect-scan-report.md\n\n"}
		<b>## E2 unstable-dep — SearchResults (warning, 12×)</b>
		{
			"\nuseEffect #1 in SearchResults re-ran 12× because `filters`\n(prop `filters`, a new object from SearchPage each render)\nhas the same content but a new identity.\nFix: memoize it with useMemo where it is created.\n\n"
		}
		<b>## N1 duplicate-request — Greeting (warning)</b>
		{
			"\nGET /api/me fired by Avatar and Greeting within 40ms.\nFix: share one request (a query cache)."
		}
	</>
);

const FAQ: [string, string][] = [
	[
		"Does it run in production?",
		"No. Every install path is dev-only, and the runtime does nothing on production React builds. It never sends data anywhere: everything stays in your browser.",
	],
	[
		"How does it know dependency names?",
		"It reads the source map of your dev build, finds the useEffect call, and parses its dependency array. No Babel plugin, no code changes. If a source map is missing it falls back to the position (dep #2).",
	],
	[
		"How is it different from React Scan or React DevTools?",
		"React Scan shows renders. DevTools shows the tree and hook values. effect-scan answers a different question: why did this effect run, what did it do, and which requests did it fire. They work fine together.",
	],
	[
		"And from React Doctor or the ESLint hooks rule?",
		"Those read your code. effect-scan watches it run, so it sees what static checks can't: a prop that is a new object every render, a loop that only happens with real data, two components asking for the same thing.",
	],
	[
		"Which React versions and frameworks?",
		"React 18 and 19. Next.js (app and pages), Vite, React Router, TanStack Start, or a plain script tag.",
	],
	[
		"Can my coding agent use it?",
		"Yes. Copy any finding for your agent from the toolbar, run `npx effect-scan report` for a markdown report with file and line, or install the agent skill with `npx effect-scan install`.",
	],
];

export function App() {
	return (
		<>
			<div className="wrap">
				<Nav />
				<main>
					<section className="hero">
						<span className="badge">
							<i /> Free and open source · React 18 and 19
						</span>
						<h1>
							Why did that <em>effect</em> run?
						</h1>
						<p className="lead">
							<b>effect-scan</b> shows every <code>useEffect</code> that runs in
							your React app, the dependency that changed, and the requests it
							fired.
						</p>
						<ul className="points">
							<li>
								<span>
									<b>No code changes.</b> One script, dev builds only.
								</span>
							</li>
							<li>
								<span>
									<b>Names the dependency</b> and the parent that keeps
									re-creating it.
								</span>
							</li>
							<li>
								<span>
									<b>Stops effect loops</b> before the tab freezes.
								</span>
							</li>
							<li>
								<span>
									<b>Traces every request</b> to the component and effect that
									sent it.
								</span>
							</li>
						</ul>
						<Install />
						<div className="ctas">
							<a className="btn primary" href={GITHUB}>
								Star on GitHub
							</a>
							<a className="btn" href="/docs/">
								Read the docs
							</a>
						</div>
					</section>

					<section id="demo">
						<p className="eyebrow">Live on this page</p>
						<h2>Same content, new object</h2>
						<p>
							The most common effect bug. The parent builds <code>filters</code>{" "}
							fresh on every render, so the child's effect runs every time even
							though nothing changed. effect-scan is running on this page: press
							the button.
						</p>
						<Window url="localhost:3000/search">
							<UnstableDemo />
						</Window>
					</section>

					<section>
						<p className="eyebrow">Loop breaker</p>
						<h2>Loops, caught before the tab freezes</h2>
						<p>
							An effect that sets the state it depends on runs forever.
							effect-scan spots it after 10 runs, names it, and stops it. Turn
							the breaker off to see the difference.
						</p>
						<Window url="localhost:3000/cart">
							<LoopDemo />
						</Window>
					</section>

					<section>
						<p className="eyebrow">Network</p>
						<h2>Every request, traced to its component</h2>
						<p>
							The network tab can't tell you which component fired a request.
							effect-scan can, and it flags duplicates, waterfalls and races.
						</p>
						<Window url="localhost:3000/feed">
							<NetworkDemo />
						</Window>
					</section>

					<section>
						<p className="eyebrow">For your agent</p>
						<h2>A report your coding agent can fix from</h2>
						<p>
							Agents write effects fast and check them never. One command loads
							your app, clicks through it, and writes every finding with the
							component, the cause and the fix.
						</p>
						<Window url="terminal">
							<pre className="term">{REPORT}</pre>
						</Window>
					</section>

					<section>
						<p className="eyebrow">CI</p>
						<h2>Catch new effect bugs in pull requests</h2>
						<p>
							<code>npx effect-scan ci</code> runs the same scan in CI, compares
							it with your baseline, and fails only on new problems.
						</p>
						<div className="window">
							<div className="check">
								<span className="ico">✕</span>
								<div>
									effect-scan / ci
									<small>
										1 new error: E3 effect-loop in CartSummary (useEffect #2)
									</small>
								</div>
							</div>
							<div className="check">
								<span className="ico pass">✓</span>
								<div>
									Baseline
									<small>14 known findings unchanged</small>
								</div>
							</div>
						</div>
					</section>

					<section>
						<p className="eyebrow">Checks</p>
						<h2>16 checks, live while you click around</h2>
						<p>Each one names the component and says how to fix it.</p>
						<div className="grid">
							{RULES.map(([id, name, desc]) => (
								<div key={id}>
									<span className="num">{id}</span>
									<b>{name}</b>
									<p>{desc}</p>
								</div>
							))}
						</div>
					</section>

					<section className="faq">
						<h2>Questions</h2>
						{FAQ.map(([q, a]) => (
							<details key={q}>
								<summary>{q}</summary>
								<p>{a}</p>
							</details>
						))}
					</section>
				</main>
			</div>
			<Footer />
		</>
	);
}
