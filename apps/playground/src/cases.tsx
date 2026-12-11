import { useEffect, useLayoutEffect, useState } from "react";

// Each case reproduces one effect-scan rule. Keep them small and obvious.

const getJson = (url: string, init?: RequestInit) =>
	fetch(url, init).then((r) => r.json());

export function Clean() {
	const [data, setData] = useState<unknown>(null);
	useEffect(() => {
		const ctrl = new AbortController();
		getJson("/api/clean", { signal: ctrl.signal })
			.then(setData)
			.catch(() => {});
		return () => ctrl.abort();
	}, []);
	return <pre>{JSON.stringify(data)}</pre>;
}

// E1: no dependency array, runs after every render.
export function E1RunsEveryRender() {
	const [n, setN] = useState(0);
	useEffect(() => {
		document.title = `clicked ${n}`;
	});
	return (
		<button type="button" onClick={() => setN(n + 1)}>
			clicks {n}
		</button>
	);
}

// E2 + N4: parent passes a new object every render; child effect refetches.
function Results({ filters }: { filters: { q: string } }) {
	useEffect(() => {
		getJson(`/api/search?q=${filters.q}`);
	}, [filters]);
	return <p>results for {filters.q}</p>;
}
export function E2UnstableDep() {
	const [tick, setTick] = useState(0);
	const filters = { q: "react" };
	return (
		<div>
			<button type="button" onClick={() => setTick(tick + 1)}>
				rerender parent {tick}
			</button>
			<Results filters={filters} />
		</div>
	);
}

// E3: effect sets state that is a dependency → loop. Capped so the tab survives.
export function E3Loop() {
	const [items, setItems] = useState<number[]>([]);
	useEffect(() => {
		if (items.length < 200) setItems([...items, items.length]);
	}, [items]);
	return <p>loop ran {items.length} times</p>;
}

// E4: derived state copied through an effect → extra render every change.
export function E4Cascade() {
	const [first, setFirst] = useState("Ada");
	const [full, setFull] = useState("");
	useEffect(() => {
		setFull(`${first} Lovelace`);
	}, [first]);
	return (
		<input
			value={first}
			onChange={(e) => setFirst(e.target.value)}
			aria-label={full}
		/>
	);
}

// E5: listener and interval with no cleanup.
export function E5MissingCleanup() {
	const [w, setW] = useState(window.innerWidth);
	useEffect(() => {
		window.addEventListener("resize", () => setW(window.innerWidth));
		setInterval(() => {}, 1000);
	}, []);
	return <p>width {w}</p>;
}

// E6: StrictMode double mount fires the fetch twice, no abort.
export function E6StrictDouble() {
	useEffect(() => {
		getJson("/api/strict");
	}, []);
	return <p>fetched once (twice in StrictMode)</p>;
}

// E7: slow effect body.
export function E7SlowEffect() {
	useEffect(() => {
		const end = performance.now() + 30;
		while (performance.now() < end) {}
	}, []);
	return <p>blocked 30ms</p>;
}

// E8: layout effect sets state → sync re-render before paint.
export function E8LayoutUpdate() {
	const [h, setH] = useState(0);
	useLayoutEffect(() => {
		setH(document.body.clientHeight);
	}, []);
	return <p>body height {h}</p>;
}

// N1: two components fetch the same URL.
function Avatar() {
	useEffect(() => {
		getJson("/api/me");
	}, []);
	return <span>avatar </span>;
}
function Greeting() {
	useEffect(() => {
		getJson("/api/me");
	}, []);
	return <span>hello</span>;
}
export function N1Duplicate() {
	return (
		<p>
			<Avatar />
			<Greeting />
		</p>
	);
}

// N2: parent → child → grandchild, each fetches after the previous one loads.
function Level({ depth }: { depth: number }) {
	const [ready, setReady] = useState(false);
	useEffect(() => {
		getJson(`/api/level/${depth}`).then(() => setReady(true));
	}, [depth]);
	return (
		<div>
			level {depth} {ready && depth < 3 && <Level depth={depth + 1} />}
		</div>
	);
}
export function N2Waterfall() {
	return <Level depth={1} />;
}

// N3: each list item fetches its own record.
function UserRow({ id }: { id: number }) {
	useEffect(() => {
		getJson(`/api/users/${id}`);
	}, [id]);
	return <li>user {id}</li>;
}
export function N3NPlusOne() {
	return (
		<ul>
			{[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
				<UserRow key={id} id={id} />
			))}
		</ul>
	);
}

// N5: search without abort; slow old responses can overwrite newer ones.
export function N5Race() {
	const [q, setQ] = useState("");
	const [shown, setShown] = useState("");
	useEffect(() => {
		getJson(`/api/search?q=${q}`).then((r) => setShown(r.q));
	}, [q]);
	return (
		<div>
			<input
				value={q}
				onChange={(e) => setQ(e.target.value)}
				aria-label="search"
			/>
			<p>showing {shown}</p>
		</div>
	);
}

// N6: failed and slow requests.
export function N6FailedSlow() {
	useEffect(() => {
		fetch("/api/fail");
		fetch("/api/slow");
	}, []);
	return <p>one 500, one slow</p>;
}

// N7: heavy response.
export function N7Heavy() {
	useEffect(() => {
		getJson("/api/heavy");
	}, []);
	return <p>600KB response</p>;
}

// N8: response handled after unmount.
function Late() {
	const [v, setV] = useState("");
	useEffect(() => {
		getJson("/api/slow").then(() => setV("done"));
	}, []);
	return <p>late {v}</p>;
}
export function N8AfterUnmount() {
	const [show, setShow] = useState(true);
	return (
		<div>
			<button type="button" onClick={() => setShow(false)}>
				unmount
			</button>
			{show && <Late />}
		</div>
	);
}
