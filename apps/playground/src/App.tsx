import { useEffect, useState } from "react";
import * as cases from "./cases";

type Name = keyof typeof cases;
const names = Object.keys(cases) as Name[];
const current = (): Name => {
	const h = location.hash.slice(1);
	return (names as string[]).includes(h) ? (h as Name) : "Clean";
};

export function App() {
	const [name, setName] = useState<Name>(current);
	useEffect(() => {
		const onHash = () => setName(current());
		window.addEventListener("hashchange", onHash);
		return () => window.removeEventListener("hashchange", onHash);
	}, []);
	// biome-ignore lint/performance/noDynamicNamespaceImportAccess: playground picks a case by name
	const Case = cases[name];
	return (
		<main style={{ fontFamily: "system-ui", padding: 16 }}>
			<nav style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
				{names.map((n) => (
					<a
						key={n}
						href={`#${n}`}
						style={{ fontWeight: n === name ? 700 : 400 }}
					>
						{n}
					</a>
				))}
			</nav>
			<h1>{name}</h1>
			<Case key={name} />
		</main>
	);
}
