type Net = {
	expect: (
		method: string,
		url: string,
		library?: string,
		skip?: string,
	) => void;
};
// Set by the running tracer (any bundle). Without it, tracking is a no-op.
const net = () =>
	(globalThis as { __EFFECT_SCAN_NET__?: Net }).__EFFECT_SCAN_NET__;

// This file's own frames are not the app's call site.
const own = (() => {
	const m = /((?:[a-z][\w+.-]*:\/\/|\/)[^\s()]+?)(?:\?[^\s():]*)?:\d+:\d+/.exec(
		(new Error().stack ?? "").split("\n").find((l) => /:\d+:\d+/.test(l)) ?? "",
	);
	return m?.[1];
})();

const ABS = /^[a-z][\w+.-]*:\/\//i;
const join = (base: unknown, url: string) =>
	typeof base === "string" && base && !ABS.test(url)
		? `${base.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`
		: url;

type Parse = (
	name: string | null,
	args: unknown[],
	target: unknown,
) => { method: string; url: string } | null;

type Config = { url?: string; method?: string; baseURL?: string };
const parseAxios: Parse = (name, args, target) => {
	const [a, b] = args;
	let url: unknown;
	let config: Config | undefined;
	if (name === null || name === "request") {
		if (typeof a === "string") [url, config] = [a, b as Config];
		else [config, url] = [a as Config, (a as Config | undefined)?.url];
	} else
		[url, config] = [a, args[/^(post|put|patch)/.test(name) ? 2 : 1] as Config];
	if (typeof url !== "string") return null;
	const method =
		name && name !== "request"
			? name.replace(/Form$/, "")
			: (config?.method ?? "get");
	const base =
		config?.baseURL ??
		(target as { defaults?: { baseURL?: string } }).defaults?.baseURL;
	return { method, url: join(base, url) };
};

const parseKy: Parse = (name, [input, options]) => {
	const o = options as { method?: string; prefixUrl?: string } | undefined;
	const req = input as { url?: string; method?: string; href?: string };
	const url = typeof input === "string" ? input : (req?.url ?? req?.href);
	if (typeof url !== "string") return null;
	return {
		method: name ?? o?.method ?? req?.method ?? "get",
		url: join(o?.prefixUrl, url),
	};
};

const track = <T extends object>(
	client: T,
	library: string,
	methods: string[],
	parse: Parse,
): T => {
	const note = (name: string | null, args: unknown[]) => {
		try {
			const r = parse(name, args, client);
			if (r) net()?.expect(r.method, r.url, library, own);
		} catch {}
	};
	const wrapped = new Map<string, unknown>();
	return new Proxy(client, {
		apply(target, self, args) {
			note(null, args);
			return Reflect.apply(target as (...a: unknown[]) => unknown, self, args);
		},
		get(target, prop, receiver) {
			const value = Reflect.get(target, prop, receiver);
			if (
				typeof prop !== "string" ||
				typeof value !== "function" ||
				!methods.includes(prop)
			)
				return value;
			let fn = wrapped.get(prop);
			if (!fn) {
				fn = (...args: unknown[]) => {
					note(prop, args);
					return Reflect.apply(value, target, args);
				};
				wrapped.set(prop, fn);
			}
			return fn;
		},
	});
};

/**
 * Wraps an axios instance so its requests keep their owner (effect, event, call site)
 * across async request interceptors. Use the returned instance.
 *
 * ```ts
 * import { trackAxios } from "effect-scan/http";
 * export const api = trackAxios(axios.create({ baseURL: "/api" }));
 * ```
 */
export const trackAxios = <T extends object>(instance: T): T =>
	track(
		instance,
		"axios",
		[
			"request",
			"get",
			"delete",
			"head",
			"options",
			"post",
			"put",
			"patch",
			"postForm",
			"putForm",
			"patchForm",
		],
		parseAxios,
	);

/**
 * Wraps a ky instance so its requests keep their owner (effect, event, call site); ky always
 * waits a microtask before fetching. Use the returned instance.
 *
 * ```ts
 * import ky from "ky";
 * import { trackKy } from "effect-scan/http";
 * export const api = trackKy(ky.create({ prefixUrl: "/api" }));
 * ```
 */
export const trackKy = <T extends object>(instance: T): T =>
	track(
		instance,
		"ky",
		["get", "post", "put", "patch", "delete", "head"],
		parseKy,
	);
