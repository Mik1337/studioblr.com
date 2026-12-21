// @ts-check
import { faviconFiles, faviconMiddleware } from "./favicon.js";

/**
 * Serves the shared favicon set from the site root in dev and emits it into
 * the build output.
 *
 * @returns {import("vite").Plugin}
 */
export default function studioblrAssets() {
  return {
    name: "@studioblr/assets",
    async configureServer(server) {
      server.middlewares.use(await faviconMiddleware());
    },
    async generateBundle() {
      for (const { name, source } of await faviconFiles()) {
        this.emitFile({ type: "asset", fileName: name, source });
      }
    },
  };
}
