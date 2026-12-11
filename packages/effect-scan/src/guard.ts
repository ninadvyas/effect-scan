let failed = false;
let onFail: (() => void) | null = null;

/** What to do after the first internal error (start() passes stop). Re-arms the notice. */
export const onInternalError = (fn: (() => void) | null) => {
	failed = false;
	onFail = fn;
};

/** An error in effect-scan's own code: log once, shut down, never rethrow into the app. */
export const fail = (error: unknown) => {
	if (failed) return;
	failed = true;
	try {
		console.warn(
			"[effect-scan] stopped after an internal error. Your app is not affected; please report this.",
			error,
		);
		onFail?.();
	} catch {}
};
