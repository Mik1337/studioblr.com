import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import studioblrAssets from "@studioblr/assets/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), studioblrAssets()],
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 4321,
    // The ratings API runs in the Worker; start it with `pnpm dev:worker`.
    proxy: {
      "/api": { target: "http://localhost:8787" },
    },
  },
});
