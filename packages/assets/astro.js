// @ts-check
import { cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { faviconDir, faviconMiddleware } from "./favicon.js";

/**
 * Serves the shared favicon set from the site root in dev and copies it into
 * the build output.
 *
 * @returns {import("astro").AstroIntegration}
 */
export default function studioblrAssets() {
  return {
    name: "@studioblr/assets",
    hooks: {
      "astro:server:setup": async ({ server }) => {
        server.middlewares.use(await faviconMiddleware());
      },
      "astro:build:done": async ({ dir }) => {
        await cp(fileURLToPath(faviconDir), fileURLToPath(dir), { recursive: true });
      },
    },
  };
}
