import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fakeApi } from "./api";

export default defineConfig({ plugins: [react(), fakeApi()] });
