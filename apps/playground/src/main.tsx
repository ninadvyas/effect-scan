// effect-scan (and bippy) must load before react-dom.
import { start } from "effect-scan";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

start({ ui: true, log: true });

const root = document.getElementById("root");
if (root) {
	createRoot(root).render(
		<StrictMode>
			<App />
		</StrictMode>,
	);
}
