import { readFile } from "node:fs/promises";
import { type Fiber, getFiber, isCompositeFiber, traverseFiber } from "bippy";
import { act, useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { getDepNames, parseDepNames } from "./dep-names";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

test("reads simple dependency names", () => {
	expect(parseDepNames("useEffect(() => {}, [a, b])", 1, 1)).toEqual([
		"a",
		"b",
	]);
});

test("handles nested calls, strings, comments and member access", () => {
	const src = [
		// biome-ignore lint/suspicious/noTemplateCurlyInString: source text under test
		"  React.useEffect(() => {",
		'    fetch(`/api/${id}`, { method: "GET" }); // ) ]',
		"    /* , ) */",
		"  }, [user.id, items[0], fn(a, b), 'x,y'])",
	].join("\n");
	expect(parseDepNames(src, 1, 3)).toEqual([
		"user.id",
		"items[0]",
		"fn(a, b)",
		"'x,y'",
	]);
});

test("no dependency array returns null, empty array returns []", () => {
	expect(parseDepNames("useEffect(() => {})", 1, 1)).toBeNull();
	expect(parseDepNames("useEffect(() => {}, [])", 1, 1)).toEqual([]);
	expect(parseDepNames("useEffect(() => {}, deps)", 1, 1)).toBeNull();
});

const useTracked = (value: number) => {
	useEffect(() => {}, [value]);
};

function Profile({ id, name }: { id: number; name: string }) {
	useEffect(() => {}, [id, name]);
	useLayoutEffect(() => {});
	useTracked(id);
	return <div />;
}

test("maps a component's effects to their dependency names, including custom hooks", async () => {
	const el = document.createElement("div");
	act(() => createRoot(el).render(<Profile id={1} name="a" />));
	const host = getFiber(el.firstChild as Element);
	const fiber = traverseFiber(host, (f) => isCompositeFiber(f), true) as Fiber;
	const names = await getDepNames(fiber, (file) => readFile(file, "utf8"));
	expect(names).toEqual([["id", "name"], null, ["value"]]);
});
