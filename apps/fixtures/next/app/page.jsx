"use client";
import { useEffect, useState } from "react";

export default function Ticker() {
	const [n, setN] = useState(0);
	// Planted bug (E1): no dependency array, runs after every render.
	useEffect(() => {
		document.title = `tick ${n}`;
	});
	useEffect(() => {
		if (n < 5) setTimeout(() => setN(n + 1), 20);
	}, [n]);
	return <p>{n}</p>;
}
