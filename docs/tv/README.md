# World TV: overview and architecture

World TV by Studio BLR is a retro TV set in a browser. Viewers flip through free live
channels from around the world on a CRT (or flatscreen), pick a country from a
remote, search a TV Guide, and see the channel's country light up on a wall map
with its local time.

There is no backend that touches video. The app only plays public streams
listed by [iptv-org](https://github.com/iptv-org/iptv), straight from the
broadcaster's servers into the viewer's `<video>` element. The server side
exists for two small jobs:

1. **Popularity**: count minutes actually watched, so the Guide's Popular
   list can order a country's channels most watched first.
2. **Health**: notice streams that several viewers can't play, and hide them
   from Popular for a few days.

## The pieces

| Piece            | Where                                                                    | Role                                                                                            |
| ---------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Channel importer | [`tv/scripts/import-channels.mjs`](../../tv/scripts/import-channels.mjs) | Build-time script that turns the iptv-org API into `public/channels/<CC>.json` files            |
| React app        | [`tv/src/`](../../tv/src/)                                               | Vite + React 19 single-page app: the room, the set, the player, the remote, the guide, the map  |
| Worker           | [`tv/worker/index.ts`](../../tv/worker/index.ts)                         | Serves the static build and a tiny `/api/*` (geo, ratings, watch and health reports)            |
| Durable Object   | [`tv/worker/ratings.ts`](../../tv/worker/ratings.ts)                     | `CountryRatings`, one instance per country, storing watch minutes and stream failures in SQLite |
| Config           | [`tv/wrangler.jsonc`](../../tv/wrangler.jsonc)                           | Worker name, custom domain, asset binding, Durable Object binding, rate limiters, migrations    |

Everything ships as one Cloudflare Worker named `studioblr-tv`, on the custom
domain `tv.studioblr.com`.

## How it fits together

```mermaid
flowchart LR
  subgraph Build["Build time (pnpm build)"]
    API["iptv-org API<br/>channels, feeds, streams,<br/>logos, blocklist, countries"] --> Import["import-channels.mjs"]
    Import --> Files["public/channels/index.json<br/>public/channels/CC.json"]
    Files --> Vite["vite build → dist/"]
  end

  subgraph Edge["Cloudflare (tv.studioblr.com)"]
    Assets["Static assets (dist/)"]
    Worker["Worker fetch handler"]
    DO["CountryRatings<br/>Durable Object<br/>(one per country)"]
    Worker -- "/api/*" --> DO
    Worker -- "everything else" --> Assets
  end

  subgraph Browser
    App["React app"]
    Video["video element<br/>(native HLS or hls.js)"]
  end

  Vite --> Assets
  App -- "GET /channels/*.json" --> Assets
  App -- "GET /api/geo, /api/ratings<br/>POST /api/watch, /api/health" --> Worker
  Video -- "HLS playlists and segments" --> Broadcasters["Broadcaster stream servers"]
```

## Life of a visit

1. The browser loads `/`. The homepage goes through the Worker first (so
   Discord's crawler can get a square preview image); every other static file is
   served straight from the asset store.
2. An inline script in `index.html` sets the room to light or dark before first
   paint.
3. `TvProvider` ([`tv-context.tsx`](../../tv/src/lib/tv-context.tsx)) reads the
   URL, then fetches `/channels/index.json` (the list of countries) and
   `/api/geo` (the viewer's country from Cloudflare) in parallel.
4. It picks a country: the one in the URL, else the viewer's own, else India
   (BLR is Bengaluru), else the first in the catalog.
5. It loads that country's channels, `/channels/<CC>.json`, together with
   `/api/ratings?country=<CC>`. The lineup stays in catalog order. The Guide's
   Popular pill uses the ratings to sort by minutes watched and to drop
   channels that keep failing to play.
6. The first catalog channel is tuned. The `<video>` element plays it, with
   native HLS on Safari or a lazily loaded `hls.js` elsewhere. If it doesn't
   start, the channel's backup streams are tried in turn.
7. The player reports once whether the channel played (`POST /api/health`),
   and while it's on screen, audible and visible, one watch minute every
   minute (`POST /api/watch`).
8. The Worker validates each report, turns the viewer's IP into a private
   daily-rotating key, and forwards it to that country's `CountryRatings`
   Durable Object over RPC.

## Read next

- [Channel catalog](channel-catalog.md): where channels come from and which streams are kept.
- [Streaming and playback](streaming.md): how a channel is tuned and what happens when it fails.
- [Worker and HTTP API](worker-api.md): the routes and their rules.
- [Ratings Durable Object](durable-object.md): how popularity and health are stored.
- [Frontend](frontend.md): state management and the UI.
- [Development and deployment](development.md): running and shipping it.
