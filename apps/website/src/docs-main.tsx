import { createRoot } from "react-dom/client";
import { Docs } from "./Docs";
import "./styles.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Docs />);
