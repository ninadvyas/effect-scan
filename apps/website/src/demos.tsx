import { useEffect, useMemo, useState } from "react";
import { Log } from "./Log";
import { resetLoops, setBreaker } from "./scan";

/* Demo 1: a new object every render makes the child's effect run every time. */
function SearchResults({ filters }: { filters: { q: string } }) {
	useEffect(() => {
		// imagine fetch(`/api/search?q=${filters.q}`) here
	}, [filters]);
	return <p className="mock">Results for “{filters.q}”</p>;
}

// Production builds shorten function names; the live log matches on these.
SearchResults.displayName = "SearchResults";

export function UnstableDemo() {
	const [renders, setRenders] = useState(0);
	const [fixed, setFixed] = useState(false);
	const stable = useMemo(() => ({ q: "react" }), []);
	const filters = fixed ? stable : { q: "react" };
	return (
		<div className="demo">
			<div className="stage">
				<pre className="snippet">
					{fixed
						? "const filters = useMemo(() => ({ q: 'react' }), [])"
						: "const filters = { q: 'react' }  // new object every render"}
				</pre>
				<SearchResults filters={filters} />
				<div className="row">
					<button type="button" onClick={() => setRenders(renders + 1)}>
						Re-render parent
					</button>
					<label className="toggle">
						<input
							type="checkbox"
							checked={fixed}
							onChange={(e) => setFixed(e.target.checked)}
						/>{" "}
						Fix with useMemo
					</label>
				</div>
			</div>
			<Log components={["SearchResults"]} empty="Press “Re-render parent”." />
		</div>
	);
}

/* Demo 2: an effect that sets the state it depends on. */
function Counter({ onCount }: { onCount: (n: number) => void }) {
	const [items, setItems] = useState<number[]>([]);
	useEffect(() => {
		onCount(items.length);
		if (items.length < 400) setItems([...items, items.length]);
	}, [items, onCount]);
	return null;
}

Counter.displayName = "Counter";

export function LoopDemo() {
	const [run, setRun] = useState(0);
	const [count, setCount] = useState(0);
	const [breaker, setBreakerState] = useState(true);
	useEffect(() => setBreaker(breaker), [breaker]);
	const start = () => {
		resetLoops();
		setCount(0);
		setRun(run + 1);
	};
	return (
		<div className="demo">
			<div className="stage">
				<pre className="snippet">
					{
						"useEffect(() => {\n  setItems([...items, items.length])\n}, [items])"
					}
				</pre>
				<p className="mock">
					Effect ran <b className="num">{count}</b> times
					{run > 0 && count >= 400 && " (capped at 400 for this page)"}
				</p>
				<div className="row">
					<button type="button" onClick={start}>
						{run ? "Run again" : "Start the loop"}
					</button>
					<label className="toggle">
						<input
							type="checkbox"
							checked={breaker}
							onChange={(e) => setBreakerState(e.target.checked)}
						/>{" "}
						Loop breaker
					</label>
				</div>
				{run > 0 && <Counter key={run} onCount={setCount} />}
			</div>
			<Log components={["Counter"]} runs={false} empty="Start the loop." />
		</div>
	);
}

/* Demo 3: network tracing preview (simulated timings). */
type Bar = {
	label: string;
	from: string;
	start: number;
	dur: number;
	flag?: string;
};
const BEFORE: Bar[] = [
	{ label: "GET /api/me", from: "Avatar", start: 0, dur: 30 },
	{
		label: "GET /api/me",
		from: "Greeting",
		start: 2,
		dur: 30,
		flag: "duplicate",
	},
	{ label: "GET /api/posts", from: "Feed", start: 0, dur: 35 },
	{
		label: "GET /api/comments?post=1",
		from: "Comments",
		start: 36,
		dur: 30,
		flag: "waterfall",
	},
	{
		label: "GET /api/likes?post=1",
		from: "Likes",
		start: 67,
		dur: 28,
		flag: "waterfall",
	},
];
const AFTER: Bar[] = [
	{ label: "GET /api/me", from: "useMe (shared)", start: 0, dur: 30 },
	{
		label: "GET /api/posts?include=comments,likes",
		from: "Feed",
		start: 0,
		dur: 40,
	},
];

export function NetworkDemo() {
	const [fixed, setFixed] = useState(false);
	const [play, setPlay] = useState(0);
	const bars = fixed ? AFTER : BEFORE;
	const total = Math.max(...bars.map((b) => b.start + b.dur));
	useEffect(() => {
		const t = setTimeout(() => setPlay((p) => p + 1), 50);
		return () => clearTimeout(t);
	}, []);
	return (
		<div className="demo">
			<div className="timeline" key={`${fixed}-${play}`}>
				{bars.map((b, i) => (
					<div className="tl-row" key={`${b.label}-${b.from}`}>
						<div className="tl-label">
							<code>{b.label}</code>
							<span className="muted"> from {b.from}</span>
							{b.flag && <span className="tag hit">{b.flag}</span>}
						</div>
						<div className="tl-track">
							<div
								className={`tl-bar ${b.flag ? "is-bad" : ""}`}
								style={{
									left: `${(b.start / 100) * 100}%`,
									width: `${(b.dur / 100) * 100}%`,
									animationDelay: `${i * 90}ms`,
								}}
							/>
						</div>
					</div>
				))}
				<div className="tl-foot">
					<span className="muted">page ready after</span>{" "}
					<b className="num">{total * 10}ms</b>
				</div>
			</div>
			<div className="row">
				<button type="button" onClick={() => setFixed(!fixed)}>
					{fixed ? "Show the problem" : "Apply the fixes"}
				</button>
				<span className="muted small">
					Preview with simulated timings. Network tracing ships in v0.5.
				</span>
			</div>
		</div>
	);
}
