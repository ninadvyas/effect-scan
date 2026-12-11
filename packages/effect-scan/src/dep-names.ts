import type { Fiber } from "bippy";
import {
	getFiberHooks,
	getSourceContentFromSourceMap,
	getSourceMap,
	type HookSource,
	type HooksNode,
	symbolicateStack,
} from "bippy/source";

const EFFECT_HOOKS = new Set(["Effect", "LayoutEffect", "InsertionEffect"]);
const OPEN = "([{";
const CLOSE = ")]}";

/**
 * Splits `text` on top-level commas, skipping strings, template literals,
 * comments and nested brackets. Returns the pieces and where scanning stopped.
 */
const splitTopLevel = (text: string, start: number, close: string) => {
	const parts: string[] = [];
	let depth = 0;
	let part = "";
	for (let i = start; i < text.length; i++) {
		const ch = text[i] as string;
		const next = text[i + 1];
		if (ch === "/" && next === "/") {
			i = text.indexOf("\n", i);
			if (i < 0) break;
			continue;
		}
		if (ch === "/" && next === "*") {
			i = text.indexOf("*/", i + 2) + 1;
			if (i <= 0) break;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			let j = i + 1;
			while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1;
			part += text.slice(i, j + 1);
			i = j;
			continue;
		}
		if (OPEN.includes(ch)) depth++;
		if (CLOSE.includes(ch)) {
			if (depth === 0) {
				if (ch !== close) return null;
				if (part.trim()) parts.push(part.trim());
				return { parts, end: i };
			}
			depth--;
		}
		if (ch === "," && depth === 0) {
			parts.push(part.trim());
			part = "";
			continue;
		}
		part += ch;
	}
	return null;
};

/**
 * Given source text and the 1-based position of a `useEffect(...)` call,
 * returns the dependency expressions as written, e.g. `["filters", "user.id"]`.
 * `null` when the call has no dependency array or cannot be read.
 */
export const parseDepNames = (
	source: string,
	line: number,
	column: number,
): string[] | null => {
	const lines = source.split("\n");
	if (line < 1 || line > lines.length) return null;
	let offset = column - 1;
	for (let i = 0; i < line - 1; i++) offset += (lines[i] as string).length + 1;
	const paren = source.indexOf("(", offset);
	if (paren < 0) return null;
	const args = splitTopLevel(source, paren + 1, ")");
	if (!args || args.parts.length < 2) return null;
	const deps = (args.parts[1] as string).trim();
	if (!deps.startsWith("[")) return null;
	const inner = splitTopLevel(deps, 1, "]");
	return inner ? inner.parts : null;
};

/** Call sites of a component's effect hooks, in the same order as React's effect list. */
export const getEffectHookSources = (fiber: Fiber): (HookSource | null)[] => {
	const sources: (HookSource | null)[] = [];
	const walk = (nodes: HooksNode[]) => {
		for (const node of nodes) {
			if (node.subHooks.length) walk(node.subHooks);
			else if (EFFECT_HOOKS.has(node.name)) sources.push(node.hookSource);
		}
	};
	walk(getFiberHooks(fiber));
	return sources;
};

export type ReadSource = (fileName: string) => Promise<string | null>;

/**
 * Source-map paths are often relative to the bundle (`cases.tsx`). Resolve them
 * against the bundle URL to a project-relative path (`src/cases.tsx`), which is
 * what dev servers' open-in-editor endpoints expect.
 */
export const projectPath = (file: string, bundleUrl: string) => {
	if (/^[a-z][\w+.-]*:|^\//i.test(file)) return file;
	try {
		return new URL(file, bundleUrl).pathname.slice(1);
	} catch {
		return file;
	}
};

let reading = 0;
/** True while effect-scan fetches source files / source maps to read dependency names. */
export const isReadingSources = () => reading > 0;

/** Browser default: map the bundled location back to the original file and read it. */
const resolveInBrowser = async (src: HookSource) => {
	reading++;
	try {
		return await readOriginal(src);
	} finally {
		reading--;
	}
};
const readOriginal = async (src: HookSource) => {
	if (!src.fileName || !src.lineNumber || !src.columnNumber) return null;
	const [frame] = await symbolicateStack([
		{
			fileName: src.fileName,
			lineNumber: src.lineNumber,
			columnNumber: src.columnNumber,
		},
	]);
	if (!frame?.fileName || !frame.lineNumber || !frame.columnNumber) return null;
	const map = await getSourceMap(src.fileName);
	const text = map
		? getSourceContentFromSourceMap(map, frame.fileName)
		: await fetch(src.fileName).then((r) => (r.ok ? r.text() : null));
	return text
		? {
				text,
				file: projectPath(frame.fileName, src.fileName),
				line: frame.lineNumber,
				column: frame.columnNumber,
			}
		: null;
};

interface EffectInfo {
	names: string[] | null;
	/** Original `file:line:column` of the effect call. */
	location: string | null;
}

const cache = new WeakMap<object, Promise<EffectInfo[]>>();
const done = new WeakMap<object, EffectInfo[]>();

const analyze = (
	fiber: Fiber,
	readSource?: ReadSource,
): Promise<EffectInfo[]> => {
	const key = fiber.type as object;
	const hit = key && cache.get(key);
	if (hit) return hit;
	const result = (async () => {
		let sources: (HookSource | null)[];
		try {
			sources = getEffectHookSources(fiber);
		} catch {
			return [];
		}
		return Promise.all(
			sources.map(async (src): Promise<EffectInfo> => {
				try {
					if (!src?.fileName || !src.lineNumber || !src.columnNumber)
						return { names: null, location: null };
					if (readSource) {
						const text = await readSource(src.fileName);
						return {
							names: text
								? parseDepNames(text, src.lineNumber, src.columnNumber)
								: null,
							location: `${src.fileName}:${src.lineNumber}:${src.columnNumber}`,
						};
					}
					const resolved = await resolveInBrowser(src);
					return resolved
						? {
								names: parseDepNames(
									resolved.text,
									resolved.line,
									resolved.column,
								),
								location: `${resolved.file}:${resolved.line}:${resolved.column}`,
							}
						: { names: null, location: null };
				} catch {
					return { names: null, location: null };
				}
			}),
		);
	})();
	if (key) {
		cache.set(key, result);
		result.then((list) => done.set(key, list));
	}
	return result;
};

/**
 * Dependency names for each effect of `fiber`, indexed like `getEffects(fiber)`.
 * Cached per component type. Pass `readSource` when locations already point at
 * original files (tests, Node).
 */
export const getDepNames = (
	fiber: Fiber,
	readSource?: ReadSource,
): Promise<(string[] | null)[]> =>
	analyze(fiber, readSource).then((list) => list.map((i) => i.names));

/**
 * Original `file:line:column` of an effect call, if its component's dependency
 * names were already read. Never starts a lookup.
 */
export const peekEffectLocation = (fiber: Fiber, index: number) =>
	done.get(fiber.type as object)?.[index]?.location ?? undefined;

/** Dependency names of `fiber`'s effects if already read, without starting a lookup. */
export const peekDepNames = (fiber: Fiber) =>
	done.get(fiber.type as object)?.map((i) => i.names);

// Bundled / generated file of a library: node_modules, Vite's prebundled deps, Turbopack chunks.
const LIBRARY_FILE = /node_modules[/_]|\/\.vite\/deps\//;
const library = new WeakMap<object, boolean[]>();

/**
 * True when the effect hook was called from library code (a hook in node_modules), so findings
 * about it are not something the app can fix. Sync: reads the hook call sites once per type.
 */
export const isLibraryEffect = (fiber: Fiber, index: number) => {
	const type = fiber.type as object;
	if (!type) return false;
	let list = library.get(type);
	if (!list) {
		try {
			list = getEffectHookSources(fiber).map(
				(s) => !!s?.fileName && LIBRARY_FILE.test(s.fileName),
			);
		} catch {
			list = [];
		}
		library.set(type, list);
	}
	return list[index] ?? false;
};
