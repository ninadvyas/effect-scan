import type { EffectEvent, Finding, RequestEvent } from "effect-scan";
import { type ReactNode, useEffect, useReducer, useState } from "react";
import { store } from "./scan";

type Entry =
	| { at: number; key: string; kind: "effect"; e: EffectEvent }
	| { at: number; key: string; kind: "request"; e: RequestEvent }
	| { at: number; key: string; kind: "finding"; f: Finding };

const effectLine = (e: EffectEvent): ReactNode => {
	const head = (
		<>
			<b>{e.component}</b>{" "}
			{e.kind === "layout" ? "useLayoutEffect" : "useEffect"} #{e.index + 1} ran
		</>
	);
	if (e.reason === "mount") return <>{head}: mount</>;
	if (e.reason === "no-deps")
		return (
			<>
				{head}: <span className="bad">no dependency array</span>
			</>
		);
	return (
		<>
			{head} because{" "}
			{e.changed.map((name, i) => (
				<span key={name}>
					{i > 0 && ", "}
					<code>{name}</code>
				</span>
			))}{" "}
			changed
		</>
	);
};

const requestLine = (e: RequestEvent): ReactNode => (
	<>
		<code>
			{e.method} {e.url}
		</code>{" "}
		<span className="muted">
			from <b>{e.component ?? e.initiator ?? "?"}</b>
			{e.via === "effect" && e.effect !== null && ` useEffect #${e.effect + 1}`}
			{e.via === "event" && ` on ${e.event ?? "event"}`}
			{" · "}
			{e.duration === null
				? "pending"
				: `${e.status ?? e.error ?? ""} in ${Math.round(e.duration)}ms`}
		</span>
	</>
);

/** Live feed of what effect-scan saw for the given components. */
export function Log({
	components,
	empty,
	effects = true,
	requests = true,
}: {
	components: string[];
	empty: string;
	effects?: boolean;
	requests?: boolean;
}) {
	const [since, setSince] = useState(() => performance.now());
	const [, refresh] = useReducer((n: number) => n + 1, 0);
	useEffect(() => store.subscribe(refresh), []);
	const names = new Set(components);
	const entries: Entry[] = [];
	for (const e of store.getEvents()) {
		if (e.at < since) continue;
		if (e.type === "effect" && effects && names.has(e.component))
			entries.push({
				at: e.at,
				key: `e${e.at}${e.component}${e.index}`,
				kind: "effect",
				e,
			});
		if (e.type === "request" && requests && names.has(e.component ?? ""))
			entries.push({ at: e.at, key: `r${e.id}`, kind: "request", e });
	}
	for (const f of store.getFindings())
		if (f.lastAt >= since && names.has(f.component))
			entries.push({
				at: f.firstAt < since ? f.lastAt : f.firstAt,
				key: f.id,
				kind: "finding",
				f,
			});
	entries.sort((a, b) => a.at - b.at);
	const shown = entries.slice(-40).reverse();
	return (
		<div className="log">
			<div className="log-head">
				<span className="dot" /> effect-scan · live
				<button type="button" onClick={() => setSince(performance.now())}>
					clear
				</button>
			</div>
			{shown.length === 0 ? (
				<p className="empty">{empty}</p>
			) : (
				<ol aria-live="polite">
					{shown.map((x) => (
						<li key={x.key}>
							{x.kind === "finding" ? (
								<>
									<span
										className={`tag ${x.f.severity === "info" ? "" : "hit"}`}
									>
										{x.f.rule} {x.f.name}
										{x.f.count > 1 && ` ×${x.f.count}`}
									</span>
									{x.f.message}
								</>
							) : x.kind === "effect" ? (
								effectLine(x.e)
							) : (
								requestLine(x.e)
							)}
						</li>
					))}
				</ol>
			)}
		</div>
	);
}
