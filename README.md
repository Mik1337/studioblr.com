# Studio BLR monorepo

`landing-page/` is the Astro site and the first package in this pnpm workspace.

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
