// @ts-check
import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname } from "node:path";

const faviconDir = new URL("./favicon/", import.meta.url);

const contentTypes = {
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

/**
 * Dev-server middleware that answers requests for the favicon set at the
 * site root.
 *
 * @returns {Promise<(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => void>}
 */
export async function faviconMiddleware() {
  const files = new Set(await readdir(faviconDir));
  return (req, res, next) => {
    const name = req.url?.split("?")[0].slice(1);
    if (!name || !files.has(name)) return next();
    res.setHeader(
      "Content-Type",
      contentTypes[/** @type {keyof typeof contentTypes} */ (extname(name))] ??
        "application/octet-stream",
    );
    createReadStream(new URL(name, faviconDir)).pipe(res);
  };
}

/** Every file in the favicon set, for copying into a build. */
export async function faviconFiles() {
  const names = await readdir(faviconDir);
  return Promise.all(
    names.map(async (name) => ({
      name,
      source: await readFile(new URL(name, faviconDir)),
    })),
  );
}

export { faviconDir };
