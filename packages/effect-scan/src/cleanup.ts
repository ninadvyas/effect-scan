import {
	type EffectExecution,
	type EffectRun,
	getCurrentEffect,
} from "./effects";
import { fail } from "./guard";

export type RegistrationKind = "listener" | "interval" | "observer";
export interface Registration {
	kind: RegistrationKind;
	/** e.g. `window resize`, `setInterval 1000ms`, `ResizeObserver` */
	detail: string;
}
export interface MissingCleanup {
	run: EffectRun;
	registrations: Registration[];
}

const seen = new WeakMap<EffectRun, Registration[]>();
const record = (reg: () => Registration) => {
	try {
		const run = getCurrentEffect();
		if (!run) return;
		const list = seen.get(run) ?? [];
		list.push(reg());
		seen.set(run, list);
	} catch (e) {
		fail(e);
	}
};
const targetName = (t: unknown) => {
	if (typeof window !== "undefined" && t === window) return "window";
	if (typeof document !== "undefined" && t === document) return "document";
	const tag = (t as { tagName?: string } | null)?.tagName;
	return tag
		? tag.toLowerCase()
		: ((t as object)?.constructor?.name ?? "target");
};

let installs = 0;
let restore: (() => void) | null = null;
const install = () => {
	installs++;
	if (restore) return;
	const undo: (() => void)[] = [];
	const patch = <T extends object, K extends keyof T>(
		obj: T | undefined,
		key: K,
		wrap: (orig: T[K]) => T[K],
	) => {
		if (!obj || typeof obj[key] !== "function") return;
		const orig = obj[key];
		obj[key] = wrap(orig);
		undo.push(() => {
			obj[key] = orig;
		});
	};
	const wrapListen = (orig: EventTarget["addEventListener"]) =>
		function (this: EventTarget, type: string, ...rest: unknown[]) {
			// A listener on an AbortSignal dies with the signal (routers and fetch wrappers do this).
			if (Object.prototype.toString.call(this) !== "[object AbortSignal]")
				record(() => ({
					kind: "listener",
					detail: `${targetName(this)} ${type}`,
				}));
			return (orig as (...a: unknown[]) => void).call(this, type, ...rest);
		} as EventTarget["addEventListener"];
	const proto = globalThis.EventTarget?.prototype;
	patch(proto, "addEventListener", wrapListen);
	// Some environments (jsdom) give window its own EventTarget chain.
	if (
		typeof window !== "undefined" &&
		window.addEventListener !== proto?.addEventListener
	) {
		patch(window as EventTarget, "addEventListener", wrapListen);
	}
	patch(
		globalThis,
		"setInterval",
		(orig) =>
			((handler: unknown, ms?: number, ...args: unknown[]) => {
				record(() => ({
					kind: "interval",
					detail: `setInterval ${ms ?? 0}ms`,
				}));
				return (orig as (...a: unknown[]) => unknown)(handler, ms, ...args);
			}) as typeof setInterval,
	);
	for (const name of [
		"ResizeObserver",
		"MutationObserver",
		"IntersectionObserver",
	] as const) {
		const Ctor = (globalThis as Record<string, unknown>)[name] as
			| { prototype: { observe: unknown } }
			| undefined;
		patch(
			Ctor?.prototype as { observe: (...a: unknown[]) => void } | undefined,
			"observe",
			(orig) =>
				function (this: unknown, ...args: unknown[]) {
					record(() => ({ kind: "observer", detail: name }));
					return orig.apply(this, args);
				},
		);
	}
	restore = () => {
		for (const u of undo.reverse()) u();
	};
};
const uninstall = () => {
	installs--;
	if (installs > 0 || !restore) return;
	restore();
	restore = null;
};

/**
 * E5: an effect that adds a listener, interval or observer and returns no cleanup.
 * Patches the browser APIs while alive (only records calls made inside an effect body).
 */
export const createCleanupDetector = ({
	onMissingCleanup,
}: {
	onMissingCleanup?: (m: MissingCleanup) => void;
} = {}) => {
	install();
	let stopped = false;
	return {
		observe(exec: EffectExecution) {
			const registrations = seen.get(exec.run);
			if (!registrations) return;
			seen.delete(exec.run);
			if (!registrations.length || exec.returnedCleanup !== false) return;
			onMissingCleanup?.({ run: exec.run, registrations });
		},
		stop() {
			if (stopped) return;
			stopped = true;
			uninstall();
		},
	};
};
