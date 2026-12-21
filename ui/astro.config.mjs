// @ts-check
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import studioblrAssets from "@studioblr/assets/astro";

// https://astro.build/config
export default defineConfig({
  site: "https://ui.studioblr.com",
  integrations: [react(), studioblrAssets()],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
  },
});
