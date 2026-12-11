export const RULES: [string, string, string][] = [
	[
		"E1",
		"Runs every render",
		"No dependency array, so it runs after every render.",
	],
	[
		"E2",
		"Unstable dependency",
		"Same content, new object. Traced to the parent that creates it.",
	],
	[
		"E3",
		"Effect loop",
		"Sets the state it depends on. Caught, and stopped if you want.",
	],
	[
		"E4",
		"Cascading render",
		"Copies props into state, forcing an extra render each time.",
	],
	[
		"E5",
		"Missing cleanup",
		"Adds a listener or interval and never removes it.",
	],
	[
		"E6",
		"StrictMode double run",
		"Tells expected dev double-runs apart from real bugs.",
	],
	[
		"E7",
		"Slow effect",
		"Effect body blocks the main thread for more than 16ms.",
	],
	[
		"E8",
		"Layout effect update",
		"Sets state before paint, forcing a sync re-render.",
	],
	[
		"N1",
		"Duplicate request",
		"Same request fired twice, with every caller named.",
	],
	["N2", "Waterfall", "Requests that wait on each other, parent to child."],
	[
		"N3",
		"N+1 requests",
		"One request per list item instead of one for the list.",
	],
	[
		"N4",
		"Effect-driven refetch",
		"Requests fired by an effect that runs too often.",
	],
	["N5", "Race", "Effect re-ran before its request finished, with no abort."],
	[
		"N6",
		"Failed or slow",
		"Errors and slow calls, with the component that made them.",
	],
	["N7", "Heavy response", "Responses over 500KB."],
	["N8", "After unmount", "Response handled after the component is gone."],
	[
		"N9",
		"Refetch storm",
		"The same query key refetched again and again by a library.",
	],
];
