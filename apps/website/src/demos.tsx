import type { RequestEvent } from "effect-scan";
import { useEffect, useMemo, useReducer, useState } from "react";
import { Log } from "./Log";
import { api, apiReady, engine, store } from "./scan";

// Production builds shorten function names; effect-scan reads these instead.
const named = <T extends object>(c: T, name: string) => {
	(c as { displayName?: string }).displayName = name;
	return c;
};

/* 1. A new object every render makes the child's effect run every time. */
function SearchResults({ filters }: { filters: { q: string } }) {
	useEffect(() => {
		// fetch(`/api/search?q=${filters.q}`)
	}, [filters]);
	return <p className="mock">Results for “{filters.q}”</p>;
}
named(SearchResults, "SearchResults");

function SearchPage({ fixed }: { fixed: boolean }) {
	const [, rerender] = useReducer((n: number) => n + 1, 0);
	const stable = useMemo(() => ({ q: "react" }), []);
	const filters = fixed ? stable : { q: "react" };
	return (
		<>
			<SearchResults filters={filters} />
			<div className="row">
				<button type="button" onClick={rerender}>
					Re-render SearchPage
				</button>
			</div>
		</>
	);
}
named(SearchPage, "SearchPage");

export function UnstableDemo() {
	const [fixed, setFixed] = useState(false);
	return (
		<div>
			<div className="stage">
				<pre className="snippet">
					{fixed
						? "const filters = useMemo(() => ({ q: 'react' }), [])"
						: "const filters = { q: 'react' }  // new object every render"}
				</pre>
				<SearchPage fixed={fixed} />
				<label className="toggle">
					<input
						type="checkbox"
						checked={fixed}
						onChange={(e) => setFixed(e.target.checked)}
					/>
					Fix with useMemo
				</label>
			</div>
			<Log
				components={["SearchResults"]}
				empty="Press “Re-render SearchPage” a few times."
			/>
		</div>
	);
}

/* 2. An effect that sets the state it depends on. */
function Cart({ onCount }: { onCount: (n: number) => void }) {
	const [items, setItems] = useState<number[]>([]);
	useEffect(() => {
		onCount(items.length);
		if (items.length < 300) setItems([...items, items.length]);
	}, [items, onCount]);
	return null;
}
named(Cart, "Cart");

export function LoopDemo() {
	const [run, setRun] = useState(0);
	const [count, setCount] = useState(0);
	const [breaker, setBreaker] = useState(true);
	const go = () => {
		engine.setBreaker(breaker);
		engine.resetLoops();
		setCount(0);
		setRun(run + 1);
	};
	return (
		<div>
			<div className="stage">
				<pre className="snippet">
					{
						"useEffect(() => {\n  setItems([...items, items.length])\n}, [items])"
					}
				</pre>
				<p className="mock">
					Effect ran <b className="num">{count}</b> times
					{count >= 300 && " (this page caps it at 300; a real app freezes)"}
				</p>
				<div className="row">
					<button type="button" onClick={go}>
						{run ? "Run again" : "Start the loop"}
					</button>
					<label className="toggle">
						<input
							type="checkbox"
							checked={breaker}
							onChange={(e) => setBreaker(e.target.checked)}
						/>
						Loop breaker
					</label>
				</div>
				{run > 0 && <Cart key={run} onCount={setCount} />}
			</div>
			<Log components={["Cart"]} effects={false} empty="Start the loop." />
		</div>
	);
}

/* 3. Real requests: a duplicate and a waterfall, then the fixed version. */
const mePromise: { p: Promise<unknown> | null } = { p: null };
const useMe = (shared: boolean) =>
	useEffect(() => {
		if (!shared) api("me", 220);
		else mePromise.p ??= api("me", 220);
	}, [shared]);

function Avatar({ fixed }: { fixed: boolean }) {
	useMe(fixed);
	return <span className="tag">avatar</span>;
}
named(Avatar, "Avatar");
function Greeting({ fixed }: { fixed: boolean }) {
	useMe(fixed);
	return <span className="tag">hi, Ana</span>;
}
named(Greeting, "Greeting");

function Folder({ depth }: { depth: number }) {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		api(`folder?id=${depth}`, 260).then(() => setOpen(true));
	}, [depth]);
	return open && depth < 3 ? <Folder depth={depth + 1} /> : null;
}
named(Folder, "Folder");
function Tree() {
	useEffect(() => {
		api("tree?depth=3", 300);
	}, []);
	return null;
}
named(Tree, "Tree");

const COMPONENTS = ["Avatar", "Greeting", "Folder", "Tree"];

function Timeline({ since }: { since: number }) {
	const [, refresh] = useReducer((n: number) => n + 1, 0);
	useEffect(() => store.subscribe(refresh), []);
	useEffect(() => {
		const t = setInterval(refresh, 100);
		return () => clearInterval(t);
	}, []);
	const reqs = store
		.getEvents()
		.filter(
			(e): e is RequestEvent =>
				e.type === "request" &&
				e.at >= since &&
				COMPONENTS.includes(e.component ?? ""),
		);
	const now = performance.now();
	const t0 = reqs[0]?.at ?? now;
	const end = Math.max(
		...reqs.map((r) => (r.duration === null ? now : r.at + r.duration)),
		t0 + 1,
	);
	const span = Math.max(end - t0, 1200);
	const flagged = new Set(
		store
			.getFindings()
			.filter((f) => f.lastAt >= since && f.rule.startsWith("N"))
			.map((f) => f.component),
	);
	return (
		<div className="timeline">
			{reqs.length === 0 && (
				<p className="muted small">Waiting for requests…</p>
			)}
			{reqs.map((r) => (
				<div className="tl-row" key={r.id}>
					<div className="tl-label">
						<code>{r.url.replace(/[?&]ms=\d+/, "")}</code>
						<span className="muted"> from {r.component}</span>
					</div>
					<div className="tl-track">
						<div
							className={`tl-bar ${flagged.has(r.component ?? "") ? "is-bad" : ""}`}
							style={{
								left: `${((r.at - t0) / span) * 100}%`,
								width: `${(((r.duration ?? now - r.at) || 1) / span) * 100}%`,
							}}
						/>
					</div>
				</div>
			))}
			{reqs.length > 0 && (
				<p className="muted small">
					page data ready after <b className="num">{Math.round(end - t0)}ms</b>
				</p>
			)}
		</div>
	);
}

export function NetworkDemo() {
	const [fixed, setFixed] = useState(false);
	const [run, setRun] = useState<{ n: number; since: number } | null>(null);
	const [ok, setOk] = useState<boolean | null>(null);
	useEffect(() => {
		apiReady().then(setOk);
	}, []);
	const load = (fix: boolean) => {
		mePromise.p = null;
		setFixed(fix);
		setRun({ n: (run?.n ?? 0) + 1, since: performance.now() });
	};
	return (
		<div>
			<div className="stage">
				<div className="row">
					<button
						type="button"
						disabled={ok === null}
						onClick={() => load(false)}
					>
						Load the page
					</button>
					<button
						type="button"
						disabled={ok === null}
						onClick={() => load(true)}
					>
						Load with fixes
					</button>
					{ok === false && (
						<span className="muted small">
							Demo API unavailable in this browser.
						</span>
					)}
				</div>
				{run && (
					<div className="mock" key={run.n}>
						<Avatar fixed={fixed} /> <Greeting fixed={fixed} />
						{fixed ? <Tree /> : <Folder depth={1} />}
					</div>
				)}
			</div>
			{run && <Timeline since={run.since} />}
			<Log
				components={COMPONENTS}
				effects={false}
				empty="Load the page: these are real requests, traced live."
			/>
		</div>
	);
}

/* 4. A listener added in an effect and never removed. */
let attached = 0;
const onResize = () => {};
function Tooltip({
	fixed,
	onChange,
}: {
	fixed: boolean;
	onChange: () => void;
}) {
	useEffect(() => {
		window.addEventListener("resize", onResize);
		attached++;
		onChange();
		if (!fixed) return;
		return () => {
			window.removeEventListener("resize", onResize);
			attached--;
			onChange();
		};
	}, [fixed, onChange]);
	return <p className="mock">Tooltip is open</p>;
}
named(Tooltip, "Tooltip");

export function CleanupDemo() {
	const [open, setOpen] = useState(false);
	const [fixed, setFixed] = useState(false);
	const [, refresh] = useReducer((n: number) => n + 1, 0);
	return (
		<div>
			<div className="stage">
				<pre className="snippet">
					{fixed
						? 'useEffect(() => {\n  window.addEventListener("resize", onResize)\n  return () => window.removeEventListener("resize", onResize)\n}, [])'
						: 'useEffect(() => {\n  window.addEventListener("resize", onResize)\n}, [])  // no cleanup'}
				</pre>
				{open && <Tooltip fixed={fixed} onChange={refresh} />}
				<div className="row">
					<button type="button" onClick={() => setOpen(!open)}>
						{open ? "Close tooltip" : "Open tooltip"}
					</button>
					<label className="toggle">
						<input
							type="checkbox"
							checked={fixed}
							onChange={(e) => setFixed(e.target.checked)}
						/>
						Return a cleanup
					</label>
					<span className="muted small">
						resize listeners still attached:{" "}
						<b className={`num ${attached > 1 ? "bad" : ""}`}>{attached}</b>
					</span>
				</div>
			</div>
			<Log
				components={["Tooltip"]}
				effects={false}
				empty="Open and close the tooltip a few times."
			/>
		</div>
	);
}
