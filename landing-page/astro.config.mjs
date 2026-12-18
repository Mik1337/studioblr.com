// @ts-check
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import studioblrAssets from "@studioblr/assets/astro";

// https://astro.build/config
export default defineConfig({
  integrations: [studioblrAssets()],
  vite: {
    resolve: {
      alias: {
        "~": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
  },
});
