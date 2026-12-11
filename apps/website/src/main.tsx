// bippy has to be in place before react-dom loads so the demos can see React's work.
import "bippy";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
