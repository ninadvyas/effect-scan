import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { createEngine, type Engine } from "./store";
import { createToolbar, type Toolbar } from "./toolbar";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let engine: Engine;
let bar: Toolbar;
afterEach(() => {
	bar.destroy();
	engine.stop();
});

let clicks = 0;
function Label() {
	return <em>label</em>;
}
function Card() {
	useEffect(() => {}, []);
	return (
		<button type="button" onClick={() => clicks++}>
			<Label />
		</button>
	);
}
function Other() {
	useEffect(() => {}, []);
	return <p>other</p>;
}

test("inspect: hover highlights the component, click pins the panel to it, Esc exits", async () => {
	localStorage.clear();
	engine = createEngine({ network: false });
	bar = createToolbar(engine.store);
	const host = document.createElement("div");
	document.body.append(host);
	await act(async () =>
		createRoot(host).render(
			<>
				<Card />
				<Other />
			</>,
		),
	);
	const q = <T extends Element = HTMLElement>(sel: string) =>
		bar.root.querySelector(sel) as T;
	q(".pill").click();
	q("[data-act=inspect]").click();
	expect(q("[data-act=inspect]").getAttribute("aria-pressed")).toBe("true");
	expect(document.documentElement.style.cursor).toBe("crosshair");

	// Hovering the label inside Card picks Card (has effects), not Label.
	const em = host.querySelector("em") as HTMLElement;
	em.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
	expect(q(".hl").hidden).toBe(false);
	expect(q(".hl span").textContent).toBe("Card");

	em.click();
	expect(clicks).toBe(0);
	expect(q("[data-act=inspect]").getAttribute("aria-pressed")).toBe("false");
	expect(document.documentElement.style.cursor).toBe("");
	const names = () =>
		[...bar.root.querySelectorAll(".comp b")].map((b) => b.textContent);
	expect(names()).toEqual(["Card"]);
	expect(q("[data-act=unpin]").textContent).toBe("× Card");

	q("[data-act=unpin]").click();
	expect(names().sort()).toEqual(["Card", "Other"]);

	q("[data-act=inspect]").click();
	dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
	expect(q("[data-act=inspect]").getAttribute("aria-pressed")).toBe("false");
	em.click();
	expect(clicks).toBe(1);
	host.remove();
});
