# @studioblr/tv

World TV by Studio BLR (`tv.studioblr.com`) — a Vite + React app deployed as a Cloudflare Worker with Durable Object channel ratings.

## Development

Requires Node.js `>=22.23.4` and `pnpm`.

```sh
pnpm dev:tv                              # frontend dev server (from repo root)
pnpm --filter @studioblr/tv dev:worker   # local Worker + ratings Durable Object
pnpm --filter @studioblr/tv channels     # force re-import iptv-org channel catalog
```

## Deploy

Deploys go out with Wrangler from your machine, to the `studioblr-tv` Worker on
`tv.studioblr.com`. Wrangler needs Node.js 22 or newer, so switch first if your
default is older:

```sh
nvm use 22
pnpm --filter @studioblr/tv exec wrangler login   # once per machine
pnpm deploy:tv                                    # from the repo root
```

Inside `tv/`, use `pnpm run deploy`: plain `pnpm deploy` is a built-in pnpm
command and won't run this script. The script runs `pnpm build` (imports channels if over 20 hours old, typechecks,
builds `dist/`) and then `wrangler deploy`. Deploy after pushing so the live site
matches `main`; `pnpm --filter @studioblr/tv exec wrangler deployments list`
shows what's live.

### GitHub Actions (not set up yet)

[`.github/workflows/deploy-tv.yml`](../.github/workflows/deploy-tv.yml) would
deploy on pushes to `main` that touch `tv/` and daily to refresh channels, but it
fails until these repository secrets exist (**Settings → Secrets and variables →
Actions**):

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` (with **Account → Workers Scripts → Edit**)
