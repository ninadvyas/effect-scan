import { afterEach, beforeEach, expect, test } from "vitest";
import {
	createStore,
	type EffectEvent,
	type RequestEvent,
	type Store,
} from "./store";
import {
	createToolbar,
	effectsTab,
	esc,
	findingsFor,
	networkTab,
	type Toolbar,
	timelineTab,
} from "./toolbar";

let store: Store;
let bar: Toolbar;
const frame = () => new Promise((r) => requestAnimationFrame(r));
const q = <T extends Element = HTMLElement>(sel: string) =>
	bar.root.querySelector(sel) as T;
const click = (sel: string) =>
	q(sel).dispatchEvent(new MouseEvent("click", { bubbles: true }));

beforeEach(() => {
	localStorage.clear();
	store = createStore();
	bar = createToolbar(store);
});
afterEach(() => bar.destroy());

test("pill shows finding counts and updates on new findings", async () => {
	store.addFinding({ rule: "E3", component: "A", message: "loop" });
	store.addFinding({ rule: "E1", component: "B", message: "every render" });
	store.addFinding({ rule: "E2", component: "C", message: "unstable" });
	await Promise.resolve();
	await frame();
	const counts = [...bar.root.querySelectorAll(".pill .n")].map(
		(n) => n.textContent,
	);
	expect(counts).toEqual(["1", "2", "0"]);
});

test("opens, switches tabs, remembers open state", async () => {
	expect(q(".panel").hidden).toBe(true);
	click(".pill");
	expect(q(".panel").hidden).toBe(false);
	expect(q(".pill").hidden).toBe(true);
	expect(JSON.parse(localStorage.getItem("effect-scan:toolbar") ?? "")).toEqual(
		{ open: true },
	);
	expect(q(".body").textContent).toContain("No effects recorded yet.");
	store.push({
		type: "request",
		at: 5,
		id: 1,
		method: "GET",
		url: "/api/<x>",
		status: 500,
		duration: 12,
		size: null,
		component: "List",
		fiberId: 1,
		via: "effect",
		effect: 0,
	});
	click("[data-tab=network]");
	expect(q(".body").textContent).toContain("GET /api/<x>");
	expect(q(".body x")).toBeNull();
	expect(q(".body .error").textContent).toBe("500");
	click("[data-act=close]");
	expect(q(".panel").hidden).toBe(true);
	bar.destroy();
	localStorage.setItem("effect-scan:toolbar", '{"open":true}');
	bar = createToolbar(store);
	expect(q(".panel").hidden).toBe(false);
});

test("pause stops recording, clear empties the store", async () => {
	click(".pill");
	click("[data-act=pause]");
	expect(store.isPaused()).toBe(true);
	store.addFinding({ rule: "E3", component: "A", message: "loop" });
	expect(store.getFindings()).toHaveLength(0);
	await Promise.resolve();
	await frame();
	expect(q("[data-act=pause]").textContent).toBe("Resume");
	click("[data-act=pause]");
	store.addFinding({ rule: "E3", component: "A", message: "loop" });
	click("[data-act=clear]");
	expect(store.getFindings()).toHaveLength(0);
});

test("Alt+Shift+E toggles the panel", () => {
	const key = () =>
		dispatchEvent(
			new KeyboardEvent("keydown", {
				altKey: true,
				shiftKey: true,
				code: "KeyE",
			}),
		);
	key();
	expect(q(".panel").hidden).toBe(false);
	key();
	expect(q(".panel").hidden).toBe(true);
});

test("dragging moves the toolbar and saves its position without opening it", () => {
	const pill = q(".pill");
	pill.dispatchEvent(
		new MouseEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10 }),
	);
	dispatchEvent(new MouseEvent("pointermove", { clientX: 60, clientY: 40 }));
	dispatchEvent(new MouseEvent("pointerup", {}));
	click(".pill");
	expect(q(".panel").hidden).toBe(true);
	expect(q(".es").style.left).toBe("50px");
	expect(q(".es").style.top).toBe("30px");
	expect(JSON.parse(localStorage.getItem("effect-scan:toolbar") ?? "")).toEqual(
		{ x: 50, y: 30 },
	);
});

test("destroy removes the host and survives broken storage", () => {
	bar.destroy();
	expect(document.querySelector("[data-effect-scan=toolbar]")).toBeNull();
	const get = Storage.prototype.getItem;
	Storage.prototype.getItem = () => {
		throw new Error("blocked");
	};
	try {
		bar = createToolbar(store);
		expect(document.querySelector("[data-effect-scan=toolbar]")).not.toBeNull();
	} finally {
		Storage.prototype.getItem = get;
	}
});

test("esc escapes html", () => {
	expect(esc(`<a href="x">&'`)).toBe("&#60;a href=&#34;x&#34;&#62;&#38;&#39;");
});

const effect = (over: Partial<EffectEvent> = {}): EffectEvent => ({
	type: "effect",
	at: 0,
	component: "List",
	fiberId: 1,
	index: 0,
	kind: "passive",
	reason: "deps-changed",
	changed: ["userId"],
	duration: 1.25,
	setState: false,
	...over,
});

test("store aggregates runs per effect slot beyond the ring buffer", () => {
	const s = createStore(2);
	for (let i = 0; i < 5; i++) s.push(effect());
	s.push(effect({ index: 1, kind: "layout", duration: null }));
	expect(s.getEvents()).toHaveLength(2);
	const [a, b] = s.getSlots();
	expect(a).toMatchObject({
		component: "List",
		index: 0,
		runs: 5,
		totalMs: 6.25,
	});
	expect(b).toMatchObject({ index: 1, kind: "layout", runs: 1 });
	s.clear();
	expect(s.getSlots()).toEqual([]);
});

test("effects tab groups slots and findings by component, worst first", () => {
	const s = createStore();
	s.push(effect({ source: "/app/src/List.tsx:12:3" }));
	s.push(effect({ component: "Feed", reason: "mount", changed: [] }));
	s.addFinding({
		rule: "E3",
		key: "Feed#0",
		component: "Feed",
		effect: 0,
		message: "loops",
	});
	s.addFinding({
		rule: "E2",
		key: "List#0",
		component: "List",
		effect: 0,
		message: "unstable",
	});
	const html = (filter = {}) => {
		const el = document.createElement("div");
		el.innerHTML = effectsTab(s.getFindings(), s.getSlots(), {
			severity: "",
			query: "",
			...filter,
		});
		return el;
	};
	const all = html();
	const titles = [...all.querySelectorAll(".comp b")].map((b) => b.textContent);
	expect(titles).toEqual(["Feed", "List"]);
	expect(all.textContent).toContain("Fix: The effect sets state");
	expect(all.textContent).toContain(
		"#1 useEffect 1 run · changed userId · 1.3ms",
	);
	expect(all.querySelector("[data-open]")?.textContent).toBe("List.tsx:12:3");
	expect(html({ severity: "error" }).querySelectorAll(".comp")).toHaveLength(1);
	expect(html({ query: "lis" }).querySelector(".comp b")?.textContent).toBe(
		"List",
	);
	expect(html({ query: "zzz" }).textContent).toContain("Nothing matches");
});

test("filter inputs re-render the effects list and keep focus", () => {
	store.push(effect());
	store.push(effect({ component: "Feed" }));
	click(".pill");
	const input = q<HTMLInputElement>("[data-filter=query]");
	input.focus();
	input.value = "feed";
	input.dispatchEvent(new Event("input", { bubbles: true }));
	expect(
		[...bar.root.querySelectorAll(".comp b")].map((b) => b.textContent),
	).toEqual(["Feed"]);
	expect(bar.root.activeElement).toBe(input);
	click("[data-tab=timeline]");
	expect(q(".tools").hidden).toBe(true);
});

test("copy for agent puts the markdown report on the clipboard and shows a toast", async () => {
	const copied: string[] = [];
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: async (t: string) => void copied.push(t) },
	});
	store.push(effect({ source: "src/List.tsx:12:3" }));
	store.addFinding({
		rule: "E2",
		key: "List#0",
		component: "List",
		effect: 0,
		message: "unstable",
	});
	click(".pill");
	click("[data-act=copy]");
	await Promise.resolve();
	await Promise.resolve();
	expect(copied[0]).toContain("# effect-scan report");
	expect(copied[0]).toContain("## E2 unstable-dep — List (warning)");
	expect(copied[0]).toContain("Source: src/List.tsx:12:3");
	expect(q(".toast").hidden).toBe(false);
	expect(q(".toast").textContent).toBe("Copied report for your agent");

	await frame();
	click("[data-copy]");
	await Promise.resolve();
	await Promise.resolve();
	expect(copied[1]).toBe(
		"## E2 unstable-dep — List (warning)\n\nunstable\n\nSource: src/List.tsx:12:3\n\nFix: Memoize the value with useMemo / useCallback where it is created, or depend on its primitive fields.\n",
	);
	expect(q(".toast").textContent).toBe("Copied finding");
	Reflect.deleteProperty(navigator, "clipboard");
});

test("blocked clipboard falls back and reports failure in the toast", async () => {
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: {
			writeText: async () => {
				throw new Error("denied");
			},
		},
	});
	document.execCommand = () => false;
	click(".pill");
	click("[data-act=copy]");
	await new Promise((r) => setTimeout(r, 0));
	expect(q(".toast").textContent).toBe("Copy failed: clipboard blocked");
	Reflect.deleteProperty(navigator, "clipboard");
});

const request = (over: Partial<RequestEvent> = {}): RequestEvent => ({
	type: "request",
	at: 0,
	id: 1,
	method: "GET",
	url: "/api/users/1",
	status: 200,
	duration: 40,
	size: 2048,
	component: "List",
	fiberId: 1,
	via: "effect",
	effect: 0,
	...over,
});

test("findingsFor matches network findings by url, route and chain", () => {
	const s = createStore();
	s.addFinding({
		rule: "N1",
		key: "a",
		component: "List",
		message: "dup",
		evidence: { method: "GET", url: "/api/users/1" },
	});
	s.addFinding({
		rule: "N3",
		key: "b",
		component: "List",
		message: "n+1",
		evidence: { method: "GET", url: "/api/users/9", route: "/api/users/:id" },
	});
	s.addFinding({
		rule: "N2",
		key: "c",
		component: "List",
		message: "chain",
		evidence: { requests: ["GET /api/users/1", "GET /api/teams"] },
	});
	s.addFinding({ rule: "E1", component: "List", message: "every render" });
	const rules = (r: RequestEvent) =>
		findingsFor(r, s.getFindings()).map((f) => f.rule);
	expect(rules(request())).toEqual(["N1", "N3", "N2"]);
	expect(rules(request({ url: "/api/users/2" }))).toEqual(["N3"]);
	expect(rules(request({ method: "POST" }))).toEqual([]);
});

test("network tab lists requests with source, size, library and filters", () => {
	const s = createStore();
	s.push(request({ library: "axios" }));
	s.push(
		request({
			id: 2,
			url: "/api/save",
			method: "POST",
			status: 500,
			component: "Form",
			via: "event",
			event: "submit",
			effect: null,
		}),
	);
	s.push(
		request({
			id: 3,
			url: "/api/ping",
			component: null,
			via: "stack",
			effect: null,
			initiator: "/src/ping.ts:4",
			status: null,
			duration: null,
			size: null,
		}),
	);
	s.addFinding({
		rule: "N6",
		key: "x",
		component: "Form",
		message: "failed",
		evidence: { method: "POST", url: "/api/save" },
	});
	const html = (filter = {}) => {
		const el = document.createElement("div");
		el.innerHTML = networkTab(s.getEvents(), s.getFindings(), {
			severity: "",
			query: "",
			...filter,
		});
		return el;
	};
	const rows = [...html().querySelectorAll(".row")].map((r) => r.textContent);
	expect(rows[0]).toContain("GET /api/ping …from /src/ping.ts:4");
	expect(rows[1]).toContain("POST /api/save 500");
	expect(rows[1]).toContain("from submit in Form");
	expect(rows[1]).toContain("N6 failed-or-slow");
	expect(rows[2]).toContain("GET /api/users/1 200 40ms · 2.0KB · axios");
	expect(rows[2]).toContain("from List · useEffect #1");
	const count = (filter: object) =>
		html(filter).querySelectorAll(".row").length;
	expect(count({ failed: true })).toBe(1);
	expect(count({ flagged: true })).toBe(1);
	expect(count({ query: "ping" })).toBe(1);
	expect(count({ component: "List", effect: 0 })).toBe(1);
	expect(count({ component: "List", effect: 1 })).toBe(0);
	expect(html({ query: "zzz" }).textContent).toContain("Nothing matches");
});

test("effect slot links to its requests and a request links back to its effect", async () => {
	store.push(effect());
	store.push(request());
	store.push(request({ id: 2 }));
	store.push(request({ id: 3, component: "Other" }));
	click(".pill");
	expect(q("[data-slot]").textContent).toBe("2 requests");
	click("[data-slot]");
	expect(q("[data-tab=network]").getAttribute("aria-selected")).toBe("true");
	expect(bar.root.querySelectorAll(".row")).toHaveLength(2);
	expect(q("[data-act=unpin]").textContent).toBe("× List #1");
	click("[data-act=failed]");
	expect(q("[data-act=failed]").getAttribute("aria-pressed")).toBe("true");
	expect(bar.root.querySelectorAll(".row")).toHaveLength(0);
	click("[data-act=failed]");
	click("[data-goto]");
	expect(q("[data-tab=effects]").getAttribute("aria-selected")).toBe("true");
	expect(q(".comp b").textContent).toBe("List");
	click("[data-act=unpin]");
	click("[data-tab=network]");
	expect(bar.root.querySelectorAll(".row")).toHaveLength(3);
});

test("timeline puts effects and requests of the last 10s on one axis per component", () => {
	const s = createStore();
	s.push(effect({ at: 1000 }));
	s.push(effect({ at: 15_000, index: 1 }));
	s.push(request({ at: 14_000, duration: 2000 }));
	s.push(
		request({
			id: 2,
			at: 16_000,
			duration: null,
			status: null,
			component: "Feed",
			effect: 0,
		}),
	);
	s.push(request({ id: 3, at: 12_000, status: 500, component: null }));
	s.addFinding({
		rule: "E2",
		key: "List#1",
		component: "List",
		effect: 1,
		message: "unstable",
	});
	const el = document.createElement("div");
	el.innerHTML = timelineTab(s.getEvents(), s.getFindings(), {}, 20_000);
	const lanes = [...el.querySelectorAll(".tl-row .tl-name")].map(
		(n) => n.textContent,
	);
	expect(lanes).toEqual(["List", "Feed", "(no component)", ""]);
	// The mount at 1s is outside the 10s window ending now (20s).
	const dots = el.querySelectorAll<HTMLElement>(".tl-dot");
	expect(dots).toHaveLength(1);
	expect(dots[0]?.style.left).toBe("50%");
	expect(dots[0]?.getAttribute("title")).toContain(
		"useEffect #2 · changed userId",
	);
	expect(dots[0]?.style.background).not.toBe("");
	const bars = [...el.querySelectorAll<HTMLElement>(".tl-bar")];
	expect(
		bars.map((b) => [parseFloat(b.style.left), parseFloat(b.style.width)]),
	).toEqual([
		[40, 20],
		[60, 40],
		[20, 0.4],
	]);
	expect(bars[2]?.classList.contains("bad")).toBe(true);
	expect(bars[1]?.getAttribute("title")).toContain("pending");
	expect(el.querySelector(".tl-axis")?.textContent).toBe("0s10.0s");
	el.innerHTML = timelineTab(
		s.getEvents(),
		s.getFindings(),
		{ component: "Feed" },
		20_000,
	);
	expect(el.querySelectorAll(".tl-track")).toHaveLength(1);
	expect(timelineTab([], [], {})).toContain("Nothing recorded yet.");
});
