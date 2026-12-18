// @ts-check
import { createReadStream } from "node:fs";
import { cp, readdir } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const faviconDir = new URL("./favicon/", import.meta.url);

const contentTypes = {
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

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
        const files = new Set(await readdir(faviconDir));
        server.middlewares.use((req, res, next) => {
          const name = req.url?.split("?")[0].slice(1);
          if (!name || !files.has(name)) return next();
          res.setHeader(
            "Content-Type",
            contentTypes[/** @type {keyof typeof contentTypes} */ (extname(name))] ??
              "application/octet-stream",
          );
          createReadStream(new URL(name, faviconDir)).pipe(res);
        });
      },
      "astro:build:done": async ({ dir }) => {
        await cp(fileURLToPath(faviconDir), fileURLToPath(dir), { recursive: true });
      },
    },
  };
}
