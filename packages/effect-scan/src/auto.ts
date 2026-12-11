// bippy must load before react-dom so React registers with its devtools hook.
import "bippy";
import { start } from "./start";

start({ ui: true });
