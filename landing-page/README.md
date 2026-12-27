# Astro Starter Kit: Basics

```sh
pnpm create astro@latest -- --template basics
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
│   └── favicon.svg
├── src
│   ├── assets
│   │   └── astro.svg
│   ├── components
│   │   └── Welcome.astro
│   ├── layouts
│   │   └── Layout.astro
│   └── pages
│       └── index.astro
└── package.json
```

To learn more about the folder structure of an Astro project, refer to [our guide on project structure](https://docs.astro.build/en/basics/project-structure/).

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `pnpm install`             | Installs dependencies                            |
| `pnpm dev`             | Starts local dev server at `localhost:4321`      |
| `pnpm build`           | Build your production site to `./dist/`          |
| `pnpm preview`         | Preview your build locally, before deploying     |
| `pnpm astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `pnpm astro -- --help` | Get help using the Astro CLI                     |

## 🚀 Deploy

The site is the `studioblr-landing-page` Cloudflare Worker (static assets from
`dist/`), served on `studioblr.com`. Deploy it with Wrangler from your machine,
using Node.js 22 or newer:

```sh
pnpm --filter landing-page exec wrangler login   # once per machine
pnpm deploy:landing                               # from the repo root
```

The script runs `astro build`, then `wrangler deploy`. Inside `landing-page/`,
use `pnpm run deploy`: plain `pnpm deploy` is a built-in pnpm command and won't
run this script.

[`.github/workflows/deploy-landing-page.yml`](../.github/workflows/deploy-landing-page.yml)
deploys to Cloudflare Pages, not this Worker, and has no secrets configured, so
it fails on every push. Use the script above instead.

## Blog

The writing page lives at `/blog` and is titled **thoughts in writing**. Posts
are Markdown files in `src/content/blog/`. Each file needs this frontmatter:

```md
---
title: A later note
description: One sentence about the post.
pubDate: 2027-01-01
updatedDate: 2027-01-08
draft: false
---

Write here.
```

The filename becomes the URL: `src/content/blog/a-later-note.md` publishes at
`/blog/a-later-note`. Set `draft: true` to keep a post out of the production
build. `/gear` is the **my gear** page and is empty for now.

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).
