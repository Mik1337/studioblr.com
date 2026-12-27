# @studioblr/ui

A [shadcn registry](https://ui.shadcn.com/docs/registry) of Studio BLR React
components, plus an Astro landing page that showcases them.

```sh
pnpm dev:ui        # from the repo root; builds the registry, then starts Astro
pnpm --filter @studioblr/ui build
```

## Layout

- `registry.json` is the registry source. Every item lists its files, npm
  `dependencies`, and `registryDependencies`.
- `src/registry/studioblr/ui/` holds the component source that ships to users.
  Components import `cn` from `@/lib/utils`; the shadcn CLI rewrites that
  import to each user's own alias.
- `src/styles/global.css` holds the Tailwind v4 theme. Its CSS variables must
  match the `theme` item in `registry.json`.
- `src/components/previews.tsx` maps registry item names to the demos rendered
  on `src/pages/index.astro`, which lists items straight from `registry.json`.
- `pnpm registry:build` runs `shadcn build` and writes the item JSON files to
  `public/r/` (git-ignored), so they are served at `/r/<name>.json`.

## Add a component

1. Write it in `src/registry/studioblr/ui/`, or pull a base shadcn component
   there to customise with `pnpm dlx shadcn@latest add <name>`, because
   `components.json` points the `ui` alias at that folder.
2. Add an item to `registry.json`.
3. Add a demo to `src/components/previews.tsx`.

## Consume the registry

`astro.config.mjs` sets `site` and `registry.json` sets `homepage`, both to
`https://ui.studioblr.com`; update them if the registry is deployed elsewhere.
In a project with a `components.json`:

```sh
pnpm dlx shadcn@latest registry add @studioblr=https://ui.studioblr.com/r/{name}.json
pnpm dlx shadcn@latest add @studioblr/theme @studioblr/button
```

## Deploy

Requires Node.js `>=22.23.4` and `pnpm`.

Build the registry JSON files (`public/r/`) and the static Astro site (`dist/`):

```sh
pnpm --filter @studioblr/ui build
```

Then upload `ui/dist/` to your static host. There's no deploy script or
Cloudflare project for the registry yet.

