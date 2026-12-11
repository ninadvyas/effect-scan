import { useState } from "react";
import { LoopDemo, NetworkDemo, UnstableDemo } from "./demos";

const RULES: [string, string, string][] = [
	[
		"E1",
		"Runs every render",
		"No dependency array, so it runs after every render.",
	],
	[
		"E2",
		"Unstable dependency",
		"Same content, new object. Traced to the parent that creates it.",
	],
	[
		"E3",
		"Effect loop",
		"Sets the state it depends on. Caught, and stopped if you want.",
	],
	[
		"E4",
		"Cascading render",
		"Copies props into state, forcing an extra render each time.",
	],
	[
		"E5",
		"Missing cleanup",
		"Adds a listener or interval and never removes it.",
	],
	[
		"E6",
		"StrictMode double run",
		"Tells expected dev double-runs apart from real bugs.",
	],
	[
		"E7",
		"Slow effect",
		"Effect body blocks the main thread for more than 16ms.",
	],
	[
		"E8",
		"Layout effect update",
		"Sets state before paint, forcing a sync re-render.",
	],
	[
		"N1",
		"Duplicate request",
		"Same request fired twice, with every caller named.",
	],
	["N2", "Waterfall", "Requests that wait on each other, parent to child."],
	[
		"N3",
		"N+1 requests",
		"One request per list item instead of one for the list.",
	],
	[
		"N4",
		"Effect-driven refetch",
		"Requests fired by an effect that runs too often.",
	],
	["N5", "Race", "Effect re-ran before its request finished, with no abort."],
	[
		"N6",
		"Failed or slow",
		"Errors and slow calls, with the component that made them.",
	],
	["N7", "Heavy response", "Responses over 500KB."],
	["N8", "After unmount", "Response handled after the component is gone."],
];

const REPORT = `## effect-scan report · localhost:3000/search

E2 unstable-dependency · SearchResults (src/search.tsx:14)
  effect #1 ran 12× in 3s because \`filters\` changed
  every time with the same content (new object).
  Created in: SearchPage (src/search-page.tsx:8)
  Fix: useMemo, or depend on \`filters.q\`.

N1 duplicate-request · GET /api/me
  Avatar (src/avatar.tsx:6) and Greeting (src/greeting.tsx:9)
  Fix: share one query.`;

function Copy({ text }: { text: string }) {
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
			{done ? "copied" : "copy"}
		</button>
	);
}

export function App() {
	return (
		<>
			<main>
				<header className="top">
					<span className="brand">
						<span className="mark" aria-hidden /> effect-scan
					</span>
					<span className="pill">in development</span>
				</header>

				<section className="hero">
					<h1>Why did that effect run?</h1>
					<p className="lead">
						effect-scan shows every <code>useEffect</code> that runs in your
						React app, the dependency that changed, and the requests it fired.
						Drop in one script. No code changes.
					</p>
					<div className="cmd">
						<code>npx effect-scan init</code>
						<Copy text="npx effect-scan init" />
					</div>
					<p className="muted small">
						Free and open source (MIT). Coming soon for React 18 and 19.
					</p>
				</section>

				<section>
					<h2>Same content, new object</h2>
					<p>
						The most common effect bug. The parent builds <code>filters</code>{" "}
						fresh on every render, so the child's effect runs every time even
						though nothing changed. Try it: this is effect-scan running live on
						this page.
					</p>
					<UnstableDemo />
				</section>

				<section>
					<h2>Loops, caught before the tab freezes</h2>
					<p>
						An effect that sets the state it depends on runs forever.
						effect-scan spots the loop after 10 runs, names the effect, and can
						stop it. Turn the breaker off to see what happens without it.
					</p>
					<LoopDemo />
				</section>

				<section>
					<h2>Every request, traced to its component</h2>
					<p>
						Duplicate calls and request chains slow pages down, and the network
						tab can't tell you which component fired them. effect-scan can, and
						links each request to the effect or click behind it.
					</p>
					<NetworkDemo />
				</section>

				<section>
					<h2>16 checks, live while you click around</h2>
					<ul className="rules">
						{RULES.map(([id, name, desc]) => (
							<li key={id}>
								<span className="rule-id">{id}</span>
								<div>
									<b>{name}</b>
									<p className="muted">{desc}</p>
								</div>
							</li>
						))}
					</ul>
				</section>

				<section>
					<h2>Made for you and your coding agent</h2>
					<p>
						Your agent writes effects fast and checks them never. Run one
						command, and it gets a report it can fix from, with file and line
						for every finding. Add it to CI to catch new problems in pull
						requests.
					</p>
					<div className="cmd">
						<code>npx effect-scan report http://localhost:3000</code>
						<Copy text="npx effect-scan report http://localhost:3000" />
					</div>
					<pre className="report">{REPORT}</pre>
				</section>

				<section className="how">
					<h2>How it works</h2>
					<ol className="steps">
						<li>
							<b>Add one script</b>
							<span className="muted">
								Dev builds only. Next.js, Vite, React Router, TanStack Start.
							</span>
						</li>
						<li>
							<b>Use your app</b>
							<span className="muted">
								Effects light up as they run. Problems show in the toolbar.
							</span>
						</li>
						<li>
							<b>Fix, or hand it off</b>
							<span className="muted">
								Copy a finding for your agent, or run the report in CI.
							</span>
						</li>
					</ol>
				</section>
			</main>
			<footer>
				<span>
					Made by{" "}
					<a href="https://makerhouse.in" target="_blank" rel="noreferrer">
						Maker House
					</a>
				</span>
				<span className="muted">MIT license · © 2026</span>
				<a href="https://makerhouse.in" target="_blank" rel="noreferrer">
					makerhouse.in
				</a>
			</footer>
		</>
	);
}
