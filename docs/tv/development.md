# Development and deployment

The repo is a pnpm workspace (`pnpm@10`, see the root `package.json`). The TV
package is `@studioblr/tv` in `tv/`. It needs Node.js `>=22.23.4`; Wrangler
needs Node 22 or newer.

## Running locally

There are two ways to run it, depending on whether you need the API.

**Frontend only**, the fastest loop:

```sh
pnpm dev:tv     # from the repo root; Vite on http://localhost:4321
```

This imports the channel catalog if it's stale, then starts Vite. `/api/*` is
proxied to `http://localhost:8787`. Without the Worker running, `/api/geo` and
`/api/ratings` fail, and the app falls back to India and catalog order.

**Frontend plus Worker and Durable Object**: in a second terminal:

```sh
pnpm --filter @studioblr/tv dev:worker   # builds, then wrangler dev on :8787
```

`dev:worker` builds `dist/` and runs the real Worker, with the ratings Durable
Object and rate limiters simulated locally by Wrangler. Keep using
`localhost:4321` for hot reload, or open `localhost:8787` to test the built
app exactly as it's served. The Worker serves the last build, so re-run it
after frontend changes you want to see on 8787.

Local Durable Object state lives in `tv/.wrangler/state/`. Delete it to reset
ratings.

### `VIEWER_SECRET` locally

Without `VIEWER_SECRET`, the Worker accepts reports but drops them (and logs an
error). To exercise ratings and health locally, create `tv/.dev.vars` (it's
git-ignored):

```sh
VIEWER_SECRET=any-long-random-string
```

## Scripts

Run from `tv/`, or from the root with `pnpm --filter @studioblr/tv <script>`.

| Script | Does |
| --- | --- |
| `dev` | Import channels if stale, then `vite` |
| `dev:worker` | `build`, then `wrangler dev --port 8787` |
| `channels` | Force a fresh channel import |
| `build` | Import channels if stale, `tsc --noEmit`, `vite build` |
| `typecheck` | `tsc --noEmit` |
| `preview` | `build`, then `wrangler dev` |
| `deploy` | `build`, then `wrangler deploy` |
| `cf-typegen` | `wrangler types`, which regenerates `worker-configuration.d.ts` (the `Env` type) |

Root shortcuts: `pnpm dev:tv`, `pnpm preview:tv`, `pnpm deploy:tv`.

Run `cf-typegen` after changing bindings in `wrangler.jsonc` so the `Env` type
matches.

## Deploying

Deploys go out with Wrangler from your machine to the `studioblr-tv` Worker on
`tv.studioblr.com`:

```sh
nvm use 22
pnpm --filter @studioblr/tv exec wrangler login   # once per machine
pnpm deploy:tv                                    # from the repo root
```

Inside `tv/`, use `pnpm run deploy`. Plain `pnpm deploy` is a built-in pnpm
command and won't run the script.

Deploy after pushing, so the live site matches `main`. Check what's live with:

```sh
pnpm --filter @studioblr/tv exec wrangler deployments list
```

### Production secret

`VIEWER_SECRET` must be set on the deployed Worker, or watch and health
reports are silently dropped:

```sh
pnpm --filter @studioblr/tv exec wrangler secret put VIEWER_SECRET
```

Rotating it changes every viewer key. Today's dedupe and failure votes then
start over, which is harmless.

### What a deploy changes

- **Static assets**: the app and a channel catalog no more than 20 hours old.
  Because the catalog is baked in, refreshing channels means redeploying.
- **Worker code**: new isolates, which also clear the Worker's per-isolate
  catalog id cache.
- **Durable Objects**: running instances restart on the new code. Their SQLite
  data persists. The constructor's `CREATE TABLE IF NOT EXISTS` statements are
  how the schema evolves. For a schema change, add statements there that are
  safe to run repeatedly.
- **Migrations**: if you add, rename or delete a Durable Object class, append a
  new tagged entry to `migrations` in `wrangler.jsonc`. Never edit existing
  entries.

## GitHub Actions (not set up yet)

[`.github/workflows/deploy-tv.yml`](../../.github/workflows/deploy-tv.yml) is
ready to deploy:

- on pushes to `main` that touch `tv/`, `packages/assets/`, the root package
  files, the lockfile or the workflow itself;
- **daily at 07:20 UTC**, to refresh the channel catalog;
- manually, with `workflow_dispatch`.

It installs with `pnpm install --frozen-lockfile`, builds with
`pnpm --filter @studioblr/tv build` (a fresh runner always imports a new
catalog), and runs `wrangler deploy`. Deploys are serialized with a
concurrency group, without cancelling one in progress.

It fails until these repository secrets exist (**Settings → Secrets and
variables → Actions**):

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`, with **Account → Workers Scripts → Edit**

Until then the catalog only refreshes when someone deploys by hand.

## Checklist for common changes

| Change | Also do |
| --- | --- |
| Add a Worker binding | Update `wrangler.jsonc`, run `cf-typegen` |
| Add or rename a Durable Object class | Export it from `worker/index.ts` and append a migration |
| Change the Durable Object schema | Use idempotent statements in the constructor |
| Edit an inline `<script>` in `index.html` | Update its `sha256` in `public/_headers` |
| Load from a new third-party origin | Update the CSP in `public/_headers` |
| Change catalog filtering | Run `pnpm --filter @studioblr/tv channels` to regenerate |
