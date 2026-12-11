import {
	type Fiber,
	getDisplayName,
	getFiberFromHostInstance,
	isCompositeFiber,
} from "bippy";
import { fail } from "./guard";
import { routeOf } from "./network-rules";
import { COLORS, colorFor, hostElements } from "./overlay";
import {
	type EffectEvent,
	type EffectSlot,
	type Finding,
	findingMarkdown,
	type RequestEvent,
	type ScanEvent,
	type Severity,
	type Store,
	toMarkdown,
} from "./store";

const STATE_KEY = "effect-scan:toolbar";
const TABS = ["effects", "network", "timeline"] as const;
type Tab = (typeof TABS)[number];
const SEVERITIES: Severity[] = ["error", "warning", "info"];
const MAX_ROWS = 200;

export const esc = (value: unknown) =>
	String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface SavedState {
	x?: number;
	y?: number;
	open?: boolean;
}
const load = (): SavedState => {
	try {
		return JSON.parse(localStorage.getItem(STATE_KEY) ?? "{}") ?? {};
	} catch {
		return {};
	}
};
const save = (state: SavedState) => {
	try {
		localStorage.setItem(STATE_KEY, JSON.stringify(state));
	} catch {}
};

const CSS = `
:host{all:initial}
.es{position:fixed;z-index:2147483647;font:12px/1.45 "Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace;color:#EDEDED}
button,input,select{font:inherit;color:inherit}
button{background:#1A1A1A;border:1px solid #2A2A2A;border-radius:6px;padding:2px 8px;cursor:pointer}
button:hover{border-color:#B4F34A}
:focus-visible{outline:1px solid #B4F34A;outline-offset:1px}
[hidden]{display:none!important}
.pill{display:flex;gap:10px;align-items:center;background:#0A0A0A;border:1px solid #2A2A2A;border-radius:999px;padding:6px 12px;cursor:grab;box-shadow:0 4px 20px rgba(0,0,0,.4)}
.dot{width:8px;height:8px;border-radius:50%;background:${COLORS.ok}}
.paused .dot{background:#555}
.counts{display:flex;gap:10px}
.n::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:5px;background:currentColor;vertical-align:1px}
.error{color:${COLORS.error}}.warning{color:${COLORS.warning}}.info{color:${COLORS.info}}
.panel{width:min(560px,calc(100vw - 16px));height:min(520px,calc(100vh - 16px));display:flex;flex-direction:column;background:#0A0A0A;border:1px solid #2A2A2A;border-radius:10px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.5)}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;background:#111;border-bottom:1px solid #222;cursor:grab}
.head b{color:${COLORS.ok};font-weight:600}
.head>*{white-space:nowrap}
.head .counts{margin-right:auto}
.tabs{display:flex;gap:4px;padding:6px 10px;border-bottom:1px solid #222;background:#111}
.tabs button{background:none;border-color:transparent;color:#999}
.tabs button[aria-selected=true]{color:${COLORS.ok};border-color:#2A2A2A;background:#1A1A1A}
.body{overflow:auto;padding:4px 10px 10px;flex:1}
.row{padding:6px 0;border-bottom:1px solid #1A1A1A;overflow-wrap:anywhere}
.tools{display:flex;gap:6px;padding:6px 10px;border-bottom:1px solid #222}
.tools input,.tools select{background:#1A1A1A;border:1px solid #2A2A2A;border-radius:6px;padding:2px 6px}
.tools input{flex:1;min-width:0}
.chip{color:${COLORS.ok}}
button[aria-pressed=true]{color:#0A0A0A;background:${COLORS.ok};border-color:${COLORS.ok}}
.copy{float:right;padding:0 6px;font-size:11px}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#111;border:1px solid ${COLORS.ok};color:${COLORS.ok};border-radius:6px;padding:6px 12px;font:12px "Geist Mono",ui-monospace,monospace;pointer-events:none}
.hl{position:fixed;z-index:2147483646;pointer-events:none;border:2px solid ${COLORS.ok};background:rgba(180,243,74,.08);border-radius:2px}
.hl span{position:absolute;left:-2px;bottom:100%;background:${COLORS.ok};color:#0A0A0A;padding:0 4px;font:11px/16px "Geist Mono",ui-monospace,monospace;white-space:nowrap}
.comp{padding:8px 0;border-bottom:1px solid #1A1A1A;overflow-wrap:anywhere}
.finding{margin:6px 0 6px 8px;padding-left:8px;border-left:2px solid #2A2A2A}
.slot{margin:4px 0 0 8px}
a{color:${COLORS.ok}}
.muted{color:#888}
button.link{background:none;border:0;padding:0;color:${COLORS.ok};text-decoration:underline;text-underline-offset:2px}
.tl{padding-top:6px}
.tl-row{display:flex;align-items:center;gap:8px;height:18px}
.tl-name{width:120px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tl-track{position:relative;flex:1;height:14px;border-left:1px solid #2A2A2A;border-bottom:1px solid #1A1A1A}
.tl-axis{flex:1;display:flex;justify-content:space-between}
.tl-dot{position:absolute;top:3px;width:8px;height:8px;margin-left:-4px;border-radius:50%}
.tl-bar{position:absolute;top:4px;height:6px;min-width:2px;border-radius:2px;background:${COLORS.info};opacity:.85}
.tl-bar.bad{background:${COLORS.error}}
.flagged{border-left:2px solid ${COLORS.warning};padding-left:8px}
.empty{color:#888;padding:24px 0;text-align:center}
`;

const counts = (findings: Finding[]) =>
	SEVERITIES.map(
		(s) =>
			`<span class="n ${s}" title="${s}">${findings.filter((f) => f.severity === s).length}</span>`,
	).join("");

const empty = (text: string) => `<div class="empty">${esc(text)}</div>`;

export interface EffectsFilter {
	severity: Severity | "";
	query: string;
	/** Exact component name, set by inspect mode. */
	component?: string;
	/** Effect index within `component` (Network tab only). */
	effect?: number;
	/** Network tab: only failed requests. */
	failed?: boolean;
	/** Network tab: only requests a finding mentions. */
	flagged?: boolean;
}

const MAX_GROUPS = 100;
const rank = (list: Finding[]) =>
	Math.min(3, ...list.map((f) => SEVERITIES.indexOf(f.severity)));
const shortPath = (source: string) => source.split(/[\\/]/).pop() ?? source;
const why = (e: EffectEvent) =>
	e.reason === "deps-changed"
		? `changed ${e.changed.join(", ") || "deps"}`
		: e.reason === "mount"
			? "mount"
			: "no deps, every render";

const findingRow = (f: Finding) =>
	`<div class="finding"><button class="copy" data-copy="${esc(f.id)}" title="Copy this finding as markdown">Copy</button><span class="${f.severity}">${esc(f.rule)} ${esc(f.name)}</span>${f.count > 1 ? ` <span class="muted">${f.count}×</span>` : ""}<div>${esc(f.message)}</div><div class="muted">Fix: ${esc(f.fix)}</div></div>`;

const slotRow = (s: EffectSlot, requests = 0) => {
	const e = s.last;
	const reqs = requests
		? ` <button class="link" data-slot="${esc(s.component)}" data-effect="${s.index}" title="Show the requests this effect fired">${requests} request${requests === 1 ? "" : "s"}</button>`
		: "";
	const ms = e.duration === null ? "" : ` · ${e.duration.toFixed(1)}ms`;
	const src = e.source
		? ` <a href="#" data-open="${esc(e.source)}" title="Open ${esc(e.source)} in editor">${esc(shortPath(e.source))}</a>`
		: "";
	return `<div class="slot"><span>#${s.index + 1} ${s.kind === "layout" ? "useLayoutEffect" : "useEffect"}</span> <span class="muted">${s.runs} run${s.runs === 1 ? "" : "s"} · ${esc(why(e))}${ms}</span>${reqs}${src}</div>`;
};

/** Effects grouped by component: findings first, then each effect slot. */
export const effectsTab = (
	findings: Finding[],
	slots: EffectSlot[],
	{ severity, query, component }: EffectsFilter,
	events: ScanEvent[] = [],
) => {
	const fired = new Map<string, number>();
	for (const e of events)
		if (e.type === "request" && e.via === "effect" && e.effect !== null) {
			const k = `${e.component}#${e.effect}`;
			fired.set(k, (fired.get(k) ?? 0) + 1);
		}
	const q = query.trim().toLowerCase();
	const groups = new Map<
		string,
		{ findings: Finding[]; slots: EffectSlot[] }
	>();
	const group = (c: string) => {
		let g = groups.get(c);
		if (!g) {
			g = { findings: [], slots: [] };
			groups.set(c, g);
		}
		return g;
	};
	for (const f of findings)
		if (!severity || f.severity === severity)
			group(f.component).findings.push(f);
	for (const s of slots)
		if (!severity || groups.has(s.component)) group(s.component).slots.push(s);
	const list = [...groups]
		.filter(
			([c]) =>
				(!component || c === component) && (!q || c.toLowerCase().includes(q)),
		)
		.map(([c, g]) => ({
			c,
			...g,
			rank: rank(g.findings),
			runs: g.slots.reduce((n, s) => n + s.runs, 0),
		}))
		.sort((a, b) => a.rank - b.rank || b.runs - a.runs)
		.slice(0, MAX_GROUPS);
	if (!list.length)
		return empty(
			findings.length || slots.length
				? "Nothing matches the filter."
				: "No effects recorded yet.",
		);
	return list
		.map(
			(g) =>
				`<section class="comp"><div><b>${esc(g.c)}</b> <span class="muted">${g.slots.length} effect${g.slots.length === 1 ? "" : "s"} · ${g.runs} run${g.runs === 1 ? "" : "s"}</span></div>${g.findings
					.sort(
						(a, b) =>
							SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
					)
					.map(findingRow)
					.join("")}${g.slots
					.sort((a, b) => a.index - b.index)
					.map((s) => slotRow(s, fired.get(`${s.component}#${s.index}`)))
					.join("")}</section>`,
		)
		.join("");
};

/** Network findings whose evidence names this request (same method + url, route or chain). */
export const findingsFor = (r: RequestEvent, findings: Finding[]) => {
	const line = `${r.method} ${r.url}`;
	return findings.filter((f) => {
		if (f.rule[0] !== "N") return false;
		const ev = f.evidence;
		if (typeof ev.query === "string") return ev.query === r.query;
		if (Array.isArray(ev.requests)) return ev.requests.includes(line);
		if (ev.method !== r.method) return false;
		if (typeof ev.route === "string") return ev.route === routeOf(r.url);
		return ev.url === r.url;
	});
};

const failed = (r: RequestEvent) =>
	(!!r.error && r.error !== "aborted") || (r.status ?? 0) >= 400;
const size = (n: number) =>
	n < 1024 ? `${n}B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)}KB`;
const source = (r: RequestEvent) => {
	const c = r.component ? esc(r.component) : "";
	const q =
		r.query === undefined
			? ""
			: ` · query ${esc(r.query)}${r.cause ? ` (${esc(r.cause)})` : ""}`;
	if (r.via === "effect" && r.effect !== null)
		return `<button class="link" data-goto="${c}" title="Show this effect">${c} · useEffect #${r.effect + 1}</button>${q}`;
	if (r.via === "event")
		return `${esc(r.event)} in <button class="link" data-goto="${c}" title="Show this component">${c}</button>${q}`;
	if (r.via === "query")
		return `<button class="link" data-goto="${c}" title="Show this component">${c}</button>${q}`;
	return `${r.initiator ? esc(r.initiator) : "unknown source"}${q}`;
};

/** Requests, newest first, each with who fired it and the findings that mention it. */
export const networkTab = (
	events: ScanEvent[],
	findings: Finding[],
	{ query, component, effect, failed: onlyFailed, flagged }: EffectsFilter,
) => {
	const all = events.filter((e): e is RequestEvent => e.type === "request");
	if (!all.length) return empty("No requests yet.");
	const q = query.trim().toLowerCase();
	const rows = all
		.filter(
			(r) =>
				(!component || r.component === component) &&
				(effect === undefined || (r.via === "effect" && r.effect === effect)) &&
				(!onlyFailed || failed(r)) &&
				(!q ||
					(r.component ?? "").toLowerCase().includes(q) ||
					r.url.toLowerCase().includes(q)),
		)
		.map((r) => ({ r, hits: findingsFor(r, findings) }))
		.filter((x) => !flagged || x.hits.length)
		.slice(-MAX_ROWS)
		.reverse();
	if (!rows.length) return empty("Nothing matches the filter.");
	return rows
		.map(({ r, hits }) => {
			const status = r.error ?? r.status ?? "…";
			const meta = [
				r.duration === null ? "" : `${Math.round(r.duration)}ms`,
				r.size === null ? "" : size(r.size),
				r.library ?? "",
			]
				.filter(Boolean)
				.join(" · ");
			return `<div class="row${hits.length ? " flagged" : ""}"><b>${esc(r.method)}</b> ${esc(r.url)} <span class="${failed(r) ? "error" : "muted"}">${esc(status)}</span>${meta ? ` <span class="muted">${esc(meta)}</span>` : ""}<div class="muted">from ${source(r)}</div>${hits.map(findingRow).join("")}</div>`;
		})
		.join("");
};

const WINDOW_MS = 10_000;
const MAX_LANES = 40;
const pct = (n: number) => `${Math.max(0, Math.min(100, n)).toFixed(2)}%`;

/**
 * Effects (dots) and requests (bars) on one time axis, one lane per component.
 * Shows the last 10s of recorded events (or everything since Clear, if less).
 */
export const timelineTab = (
	events: ScanEvent[],
	findings: Finding[],
	{ component }: Pick<EffectsFilter, "component">,
	at = performance.now(),
) => {
	if (!events.length) return empty("Nothing recorded yet.");
	const last = events.reduce(
		(t, e) =>
			Math.max(
				t,
				e.type === "request"
					? e.duration === null
						? at
						: e.at + e.duration
					: e.at,
			),
		0,
	);
	const t0 = Math.max(last - WINDOW_MS, Math.min(...events.map((e) => e.at)));
	const span = Math.max(last - t0, 1);
	const lanes = new Map<string, ScanEvent[]>();
	for (const e of events) {
		const pending = e.type === "request" && e.duration === null;
		const end = e.type === "request" ? e.at + (e.duration ?? 0) : e.at;
		if (!pending && end < t0) continue;
		const name = e.component ?? "(no component)";
		if (component && name !== component) continue;
		const lane = lanes.get(name);
		if (lane) lane.push(e);
		else lanes.set(name, [e]);
	}
	if (!lanes.size) return empty("Nothing matches the filter.");
	const x = (t: number) => pct(((t - t0) / span) * 100);
	const mark = (e: ScanEvent) => {
		if (e.type === "effect") {
			const color = colorFor(findings, e.component, [e.index]);
			const title = `${e.kind === "layout" ? "useLayoutEffect" : "useEffect"} #${e.index + 1} · ${why(e)}${e.duration === null ? "" : ` · ${e.duration.toFixed(1)}ms`} · ${((e.at - t0) / 1000).toFixed(2)}s`;
			return `<i class="tl-dot" style="left:${x(e.at)};background:${color}" title="${esc(title)}"></i>`;
		}
		const end = e.duration === null ? at : e.at + e.duration;
		const bad = failed(e) || findingsFor(e, findings).length > 0;
		const title = `${e.method} ${e.url} · ${e.error ?? e.status ?? "pending"}${e.duration === null ? "" : ` · ${Math.round(e.duration)}ms`}`;
		return `<i class="tl-bar${bad ? " bad" : ""}" style="left:${x(e.at)};width:${pct(((end - Math.max(e.at, t0)) / span) * 100)}" title="${esc(title)}"></i>`;
	};
	const rows = [...lanes]
		.sort((a, b) => b[1].length - a[1].length)
		.slice(0, MAX_LANES)
		.map(
			([name, list]) =>
				`<div class="tl-row"><span class="tl-name" title="${esc(name)}">${esc(name)}</span><span class="tl-track">${list.map(mark).join("")}</span></div>`,
		)
		.join("");
	return `<div class="tl">${rows}<div class="tl-row muted"><span class="tl-name"></span><span class="tl-axis"><span>0s</span><span>${(span / 1000).toFixed(1)}s</span></span></div></div>`;
};

/** Clipboard API, with a textarea fallback for non-secure origins (LAN IPs). */
export const writeClipboard = async (text: string) => {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const area = document.createElement("textarea");
		area.value = text;
		area.style.cssText = "position:fixed;opacity:0";
		document.body.append(area);
		area.select();
		try {
			return document.execCommand("copy");
		} catch {
			return false;
		} finally {
			area.remove();
		}
	}
};

/** Asks the dev server to open a file (Vite's `/__open-in-editor`). */
const openInEditor = (source: string) => {
	fetch(`/__open-in-editor?file=${encodeURIComponent(source)}`).catch(() => {});
};

/**
 * Shadow-DOM toolbar: a pill with finding counts that expands to a panel.
 * Draggable, remembers position, Alt+Shift+E toggles. An error stops effect-scan (guard.ts).
 */
export const createToolbar = (store: Store) => {
	const host = document.createElement("div");
	host.setAttribute("data-effect-scan", "toolbar");
	const shadow = host.attachShadow({ mode: "open" });
	shadow.innerHTML = `<style>${CSS}</style>
<div class="es">
	<button class="pill" data-drag aria-label="Open effect-scan"><span class="dot"></span><span class="counts"></span></button>
	<div class="panel" role="dialog" aria-label="effect-scan" hidden>
		<div class="head" data-drag><b>effect-scan</b><span class="counts"></span>
			<button data-act="inspect" aria-pressed="false" title="Pick a component (Esc to stop)">Inspect</button><button data-act="copy" title="Copy the report as markdown for an AI agent">Copy for agent</button><button data-act="pause">Pause</button><button data-act="clear">Clear</button><button data-act="close" aria-label="Collapse">×</button>
		</div>
		<div class="tabs" role="tablist">${TABS.map((t) => `<button role="tab" data-tab="${t}">${t[0]?.toUpperCase()}${t.slice(1)}</button>`).join("")}</div>
		<div class="tools"><button class="chip" data-act="unpin" title="Show all components" hidden></button><select data-filter="severity" aria-label="Severity"><option value="">All</option>${SEVERITIES.map((s) => `<option value="${s}">${s}</option>`).join("")}</select><input type="search" data-filter="query" placeholder="Filter components" aria-label="Filter components"><button data-act="failed" aria-pressed="false" hidden>Failed</button><button data-act="flagged" aria-pressed="false" hidden>Flagged</button></div>
		<div class="body"></div>
	</div>
</div>
<div class="hl" hidden><span></span></div>
<div class="toast" role="status" hidden></div>`;
	document.documentElement.append(host);
	const $ = <T extends Element>(sel: string) => shadow.querySelector(sel) as T;
	const box = $<HTMLElement>(".es");
	const pill = $<HTMLElement>(".pill");
	const panel = $<HTMLElement>(".panel");
	const body = $<HTMLElement>(".body");

	const state = load();
	let tab: Tab = "effects";
	const filter: EffectsFilter = { severity: "", query: "" };
	let raf = 0;
	let dead = false;

	const place = () => {
		const r = box.getBoundingClientRect();
		const x = Math.min(
			Math.max(0, state.x ?? innerWidth - r.width - 16),
			Math.max(0, innerWidth - r.width),
		);
		const y = Math.min(
			Math.max(0, state.y ?? innerHeight - r.height - 16),
			Math.max(0, innerHeight - r.height),
		);
		box.style.left = `${x}px`;
		box.style.top = `${y}px`;
	};

	const render = () => {
		raf = 0;
		guard(() => {
			const findings = store.getFindings();
			const html = counts(findings);
			for (const el of shadow.querySelectorAll(".counts")) el.innerHTML = html;
			const paused = store.isPaused();
			box.classList.toggle("paused", paused);
			$<HTMLElement>("[data-act=pause]").textContent = paused
				? "Resume"
				: "Pause";
			pill.hidden = !!state.open;
			panel.hidden = !state.open;
			for (const b of shadow.querySelectorAll("[data-tab]"))
				b.setAttribute(
					"aria-selected",
					String(b.getAttribute("data-tab") === tab),
				);
			const net = tab === "network";
			const timeline = tab === "timeline";
			$<HTMLElement>(".tools").hidden = timeline && !filter.component;
			$<HTMLElement>("[data-filter=severity]").hidden = tab !== "effects";
			$<HTMLElement>("[data-filter=query]").hidden = timeline;
			$<HTMLInputElement>("[data-filter=query]").placeholder = net
				? "Filter components or URLs"
				: "Filter components";
			for (const key of ["failed", "flagged"] as const) {
				const b = $<HTMLElement>(`[data-act=${key}]`);
				b.hidden = !net;
				b.setAttribute("aria-pressed", String(!!filter[key]));
			}
			const chip = $<HTMLElement>("[data-act=unpin]");
			chip.hidden = !filter.component;
			chip.textContent = `× ${filter.component ?? ""}${net && filter.effect !== undefined ? ` #${filter.effect + 1}` : ""}`;
			if (state.open)
				body.innerHTML =
					tab === "effects"
						? effectsTab(findings, store.getSlots(), filter, store.getEvents())
						: net
							? networkTab(store.getEvents(), findings, filter)
							: timelineTab(store.getEvents(), findings, filter);
			place();
		});
	};
	const schedule = () => {
		if (!raf && !dead) raf = requestAnimationFrame(render);
	};

	const setOpen = (open: boolean) => {
		state.open = open;
		save(state);
		render();
	};

	let drag: { dx: number; dy: number; sx: number; sy: number } | null = null;
	let dragged = false;
	const onMove = (e: PointerEvent) =>
		guard(() => {
			if (!drag) return;
			if (!dragged && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4)
				return;
			dragged = true;
			state.x = e.clientX - drag.dx;
			state.y = e.clientY - drag.dy;
			place();
		});
	const onUp = () => {
		removeEventListener("pointermove", onMove);
		if (dragged) save(state);
		drag = null;
	};
	shadow.addEventListener("pointerdown", (e) =>
		guard(() => {
			const ev = e as PointerEvent;
			const t = ev.target as Element;
			if (!t.closest("[data-drag]") || t.closest("button:not([data-drag])"))
				return;
			const r = box.getBoundingClientRect();
			drag = {
				dx: ev.clientX - r.left,
				dy: ev.clientY - r.top,
				sx: ev.clientX,
				sy: ev.clientY,
			};
			dragged = false;
			addEventListener("pointermove", onMove);
			addEventListener("pointerup", onUp, { once: true });
		}),
	);

	shadow.addEventListener("input", (e) =>
		guard(() => {
			const t = e.target as HTMLInputElement;
			const key = t.getAttribute("data-filter");
			if (key === "query") filter.query = t.value;
			else if (key === "severity") filter.severity = t.value as Severity | "";
			render();
		}),
	);

	shadow.addEventListener("click", (e) =>
		guard(() => {
			const link = (e.target as Element).closest("[data-open]");
			const one = (e.target as Element).closest("[data-copy]");
			if (one) {
				const id = one.getAttribute("data-copy");
				const f = store.getFindings().find((x) => x.id === id);
				const slot =
					f &&
					store
						.getSlots()
						.find((x) => x.component === f.component && x.index === f.effect);
				if (f) copy(findingMarkdown(f, slot?.last.source), "Copied finding");
				return;
			}
			if (link) {
				e.preventDefault();
				openInEditor(link.getAttribute("data-open") ?? "");
				return;
			}
			const t = (e.target as Element).closest("button");
			if (!t) return;
			const slot = t.getAttribute("data-slot");
			const goto = t.getAttribute("data-goto");
			if (slot !== null) {
				filter.component = slot;
				filter.effect = Number(t.getAttribute("data-effect"));
				tab = "network";
				render();
				return;
			}
			if (goto !== null) {
				filter.component = goto || undefined;
				filter.effect = undefined;
				tab = "effects";
				render();
				return;
			}
			if (dragged) {
				dragged = false;
				return;
			}
			const act = t.getAttribute("data-act");
			const next = t.getAttribute("data-tab") as Tab | null;
			if (t === pill) setOpen(true);
			else if (act === "close") setOpen(false);
			else if (act === "pause") store.setPaused(!store.isPaused());
			else if (act === "clear") store.clear();
			else if (act === "copy")
				copy(toMarkdown(store.getReport()), "Copied report for your agent");
			else if (act === "inspect") setInspecting(!inspecting);
			else if (act === "failed" || act === "flagged") {
				filter[act] = !filter[act];
				render();
			} else if (act === "unpin") {
				filter.component = undefined;
				filter.effect = undefined;
				render();
			} else if (next) {
				tab = next;
				render();
			}
		}),
	);

	const toast = $<HTMLElement>(".toast");
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	const say = (text: string) => {
		toast.textContent = text;
		toast.hidden = false;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toast.hidden = true;
		}, 1600);
	};
	const copy = (text: string, done: string) => {
		writeClipboard(text).then(
			(ok) => say(ok ? done : "Copy failed: clipboard blocked"),
			() => say("Copy failed: clipboard blocked"),
		);
	};

	// Inspect mode: hover highlights the component under the cursor, click pins the panel to it.
	const hl = $<HTMLElement>(".hl");
	let inspecting = false;
	const pick = (target: EventTarget | null) => {
		if (!(target instanceof Element) || target.closest("[data-effect-scan]"))
			return null;
		const known = new Set([
			...store.getSlots().map((s) => s.component),
			...store.getFindings().map((f) => f.component),
		]);
		let first: { fiber: Fiber; name: string } | null = null;
		for (
			let f: Fiber | null = getFiberFromHostInstance(target);
			f;
			f = f.return
		) {
			if (!isCompositeFiber(f)) continue;
			const hit = { fiber: f, name: getDisplayName(f.type) ?? "Anonymous" };
			// Prefer the nearest component effect-scan has seen, else the nearest one.
			if (known.has(hit.name)) return hit;
			first ??= hit;
		}
		return first;
	};
	const onHover = (e: Event) =>
		guard(() => {
			const hit = pick(e.target);
			const rects = hit
				? hostElements(hit.fiber).map((el) => el.getBoundingClientRect())
				: [];
			hl.hidden = !hit;
			if (!hit) return;
			const left = Math.min(...rects.map((r) => r.left), innerWidth);
			const top = Math.min(...rects.map((r) => r.top), innerHeight);
			const right = Math.max(...rects.map((r) => r.right), left);
			const bottom = Math.max(...rects.map((r) => r.bottom), top);
			Object.assign(hl.style, {
				left: `${left}px`,
				top: `${top}px`,
				width: `${right - left}px`,
				height: `${bottom - top}px`,
			});
			(hl.firstElementChild as HTMLElement).textContent = hit.name;
		});
	const onPick = (e: Event) => {
		const t = e.target as Element | null;
		if (t?.closest?.("[data-effect-scan]")) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.type !== "click") return;
		guard(() => {
			const hit = pick(t);
			setInspecting(false);
			if (!hit) return;
			filter.component = hit.name;
			filter.effect = undefined;
			setOpen(true);
		});
	};
	const BLOCK = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"];
	const setInspecting = (on: boolean) => {
		inspecting = on;
		$<HTMLElement>("[data-act=inspect]").setAttribute(
			"aria-pressed",
			String(on),
		);
		hl.hidden = true;
		document.documentElement.style.cursor = on ? "crosshair" : "";
		for (const type of ["pointermove", ...BLOCK]) {
			const fn = type === "pointermove" ? onHover : onPick;
			if (on) addEventListener(type, fn, true);
			else removeEventListener(type, fn, true);
		}
	};

	const onKey = (e: KeyboardEvent) => {
		if (inspecting && e.key === "Escape") {
			e.preventDefault();
			guard(() => setInspecting(false));
		}
		if (e.altKey && e.shiftKey && e.code === "KeyE") {
			e.preventDefault();
			guard(() => setOpen(!state.open));
		}
	};
	addEventListener("keydown", onKey);
	addEventListener("resize", schedule);
	const unsubscribe = store.subscribe(schedule);

	const destroy = () => {
		dead = true;
		clearTimeout(toastTimer);
		if (inspecting) setInspecting(false);
		if (raf) cancelAnimationFrame(raf);
		unsubscribe();
		removeEventListener("keydown", onKey);
		removeEventListener("resize", schedule);
		removeEventListener("pointermove", onMove);
		host.remove();
	};
	function guard(fn: () => void) {
		try {
			fn();
		} catch (e) {
			destroy();
			fail(e);
		}
	}

	render();
	return {
		destroy,
		setOpen,
		get root() {
			return shadow;
		},
	};
};
export type Toolbar = ReturnType<typeof createToolbar>;
