import { expect, test } from "vitest";
import { parseStack } from "./network";

const cases: [string, string, { initiator?: string; library?: string }][] = [
	[
		"Chrome, Vite, axios prebundled",
		`Error
    at XMLHttpRequest.send (http://localhost:5173/node_modules/effect-scan/dist/index.mjs:1:900)
    at http://localhost:5173/node_modules/.vite/deps/axios.js?v=4c1d2e3f:1650:15
    at new Promise (<anonymous>)
    at xhr (http://localhost:5173/node_modules/.vite/deps/axios.js?v=4c1d2e3f:1550:10)
    at Axios.request (http://localhost:5173/node_modules/.vite/deps/axios.js?v=4c1d2e3f:2100:20)
    at loadUser (http://localhost:5173/src/api.ts?t=1712345:8:18)
    at http://localhost:5173/src/App.tsx:12:5`,
		{ initiator: "/src/api.ts:8", library: "axios" },
	],
	[
		"Chrome async frames, ky",
		`Error
    at window.fetch (http://localhost:5173/node_modules/effect-scan/dist/auto.global.js:1:2000)
    at Ky._fetch (http://localhost:5173/node_modules/.vite/deps/ky.js?v=1:400:30)
    at async Ky._retry (http://localhost:5173/node_modules/.vite/deps/ky.js?v=1:380:12)
    at async load (http://localhost:5173/src/hooks/useItems.ts:20:7)`,
		{ initiator: "/src/hooks/useItems.ts:20", library: "ky" },
	],
	[
		"Firefox, pnpm layout, axios",
		`dispatchXhrRequest@http://localhost:3000/node_modules/.pnpm/axios@1.7.2/node_modules/axios/lib/adapters/xhr.js:195:13
xhr@http://localhost:3000/node_modules/.pnpm/axios@1.7.2/node_modules/axios/lib/adapters/xhr.js:15:10
fetchTodos@http://localhost:3000/src/todos.js:4:16
App/<@http://localhost:3000/src/App.jsx:9:5`,
		{ initiator: "/src/todos.js:4", library: "axios" },
	],
	[
		"Safari, SWR",
		`fetch@[native code]
fetcher@http://localhost:5173/src/fetcher.ts:2:15
@http://localhost:5173/node_modules/.vite/deps/swr.js?v=9:300:20
revalidate@http://localhost:5173/node_modules/.vite/deps/swr.js?v=9:280:5`,
		{ initiator: "/src/fetcher.ts:2" },
	],
	[
		"Safari module code, TanStack Query",
		`queryFn@http://localhost:5173/node_modules/.vite/deps/@tanstack_react-query.js?v=2:900:12
module code@http://localhost:5173/src/main.tsx:30:9`,
		{ initiator: "/src/main.tsx:30", library: "@tanstack/react-query" },
	],
	[
		"webpack dev (CRA)",
		`Error
    at dispatchXhrRequest (webpack-internal:///./node_modules/axios/lib/adapters/xhr.js:195:13)
    at Axios.request (webpack-internal:///./node_modules/axios/lib/core/Axios.js:40:10)
    at fetchUser (webpack-internal:///./src/api.js:12:63)`,
		{ initiator: "/./src/api.js:12", library: "axios" },
	],
	[
		"Next.js Turbopack chunks",
		`Error
    at dispatchXhrRequest (http://localhost:3000/_next/static/chunks/node_modules_axios_lib_9f8d2a._.js:1200:13)
    at Page (http://localhost:3000/_next/static/chunks/src_app_page_tsx_3a1b2c._.js:40:5)`,
		{
			initiator: "/_next/static/chunks/src_app_page_tsx_3a1b2c._.js:40",
			library: "axios",
		},
	],
	[
		"no app frame after an async hop",
		`Error
    at XMLHttpRequest.send (http://localhost:5173/node_modules/effect-scan/dist/index.mjs:1:900)
    at dispatchXhrRequest (http://localhost:5173/node_modules/.vite/deps/axios.js?v=4:1650:15)`,
		{ library: "axios" },
	],
	[
		"a package named like a library is not one",
		`Error
    at x (http://localhost:5173/node_modules/kysely/dist/index.js:1:1)
    at y (http://localhost:5173/node_modules/swr-devtools/dist/index.js:1:1)
    at z (http://localhost:5173/src/db.ts:3:1)`,
		{ initiator: "/src/db.ts:3" },
	],
];

test.each(cases)("%s", (_name, stack, expected) => {
	expect(parseStack(stack)).toEqual(expected);
});

test("skips the given files", () => {
	expect(
		parseStack(
			"Error\n    at a (http://x/src/own.ts:1:1)\n    at b (http://x/src/app.ts:2:1)",
			["http://x/src/own.ts"],
		),
	).toEqual({ initiator: "/src/app.ts:2" });
});
