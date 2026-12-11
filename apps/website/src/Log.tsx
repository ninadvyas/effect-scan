import { useEffect, useRef, useState } from "react";
import { type LogEntry, subscribe } from "./scan";

const line = (e: LogEntry) => {
	if (e.type === "loop")
		return (
			<>
				<b>{e.component}</b> effect #{e.index + 1} set state {e.count}× in{" "}
				{Math.max(1, Math.round(e.spanMs))}ms →{" "}
				<span className={e.stopped ? "ok" : "bad"}>
					{e.stopped ? "loop stopped" : "loop still running"}
				</span>
			</>
		);
	if (e.reason === "mount")
		return (
			<>
				<b>{e.component}</b> effect #{e.index + 1} ran: first mount
			</>
		);
	if (e.reason === "no-deps")
		return (
			<>
				<b>{e.component}</b> effect #{e.index + 1} ran:{" "}
				<span className="bad">no dependency array</span>
			</>
		);
	return (
		<>
			<b>{e.component}</b> effect #{e.index + 1} ran because{" "}
			{e.changes.map((c, i) => (
				<span key={c.name}>
					{i > 0 && ", "}
					<code>{c.name}</code> changed{" "}
					{c.sameContent ? (
						<span className="bad">(same content, new object)</span>
					) : (
						<span className="muted">
							{c.prev} → {c.next}
						</span>
					)}
				</span>
			))}
		</>
	);
};

export function Log({
	components,
	runs = true,
	empty,
}: {
	components: string[];
	runs?: boolean;
	empty: string;
}) {
	const [entries, setEntries] = useState<LogEntry[]>([]);
	const key = components.join(",");
	const box = useRef<HTMLOListElement>(null);
	useEffect(
		() =>
			subscribe(
				key.split(","),
				(e) => setEntries((prev) => [...prev.slice(-30), e]),
				runs,
			),
		[key, runs],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll to the newest entry whenever entries change
	useEffect(() => {
		box.current?.scrollTo({ top: box.current.scrollHeight });
	}, [entries]);
	return (
		<div className="log">
			<div className="log-head">
				<span className="dot" /> effect-scan
				<button type="button" className="link" onClick={() => setEntries([])}>
					clear
				</button>
			</div>
			<ol ref={box} aria-live="polite">
				{entries.length === 0 && <li className="muted">{empty}</li>}
				{entries.map((e) => (
					<li key={e.id} className="fade">
						{line(e)}
					</li>
				))}
			</ol>
		</div>
	);
}
