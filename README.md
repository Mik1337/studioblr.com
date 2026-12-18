# Studio BLR monorepo

`landing-page/` is the Astro site and the first package in this pnpm workspace.
`packages/assets/` (`@studioblr/assets`) holds static assets shared across
packages, starting with the favicon set in `packages/assets/favicon/`. Astro
sites serve that set from the site root by adding the `@studioblr/assets/astro`
integration; other packages can import single files such as
`@studioblr/assets/favicon/favicon-32x32.png`.

Use Node.js 22.23.4 or newer and pnpm 10.33.2. From the repository root:

```sh
pnpm install
pnpm dev --background
pnpm build
pnpm preview
```

`pnpm build` builds all workspace packages with a build script. `pnpm dev`
and `pnpm preview` target the landing page. To run other package scripts,
use `pnpm --filter landing-page <script>`.

To add a package, add its directory to `pnpm-workspace.yaml` and run
`pnpm install` from the root to update the shared `pnpm-lock.yaml`.

## Deploy the landing page

The [GitHub Actions workflow](.github/workflows/deploy-landing-page.yml) builds
`landing-page/` and uploads `landing-page/dist/` to Cloudflare Pages on relevant
pushes to `main`. You can also run it manually from the Actions tab on `main`.

One-time setup:

1. Use a Cloudflare Pages project with `main` as its production branch. For a new
   [Direct Upload project](https://developers.cloudflare.com/pages/get-started/direct-upload/),
   authenticate with Wrangler, then run
   `pnpm --filter landing-page exec wrangler pages project create <project-name> --production-branch=main`.
   If an existing project also deploys through Cloudflare's Git integration,
   disable its automatic deploys to avoid duplicates.
2. In GitHub **Settings → Secrets and variables → Actions**, add the repository
   secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Limit the token to
   the target account and grant **Account → Cloudflare Pages → Edit**.
3. In the **Variables** tab, add `CLOUDFLARE_PAGES_PROJECT` with the exact Pages
   project name.
