# Worker and HTTP API

[`tv/worker/index.ts`](../../tv/worker/index.ts) is the Worker's entry point.
It does three things:

1. Serves the built app from the `ASSETS` binding.
2. Rewrites the homepage's preview image for Discord.
3. Answers a small JSON API under `/api/*`, backed by the `CountryRatings`
   Durable Object (see [Ratings Durable Object](durable-object.md)).

## Routing

```ts
if (url.pathname.startsWith("/api/")) return api(request, env, ctx, url);
const response = await env.ASSETS.fetch(request);
```

In [`wrangler.jsonc`](../../tv/wrangler.jsonc), `assets.run_worker_first` is
`["/"]`. Only the homepage and `/api/*` (which has no matching asset) reach the
Worker. Every other path, like JS, CSS, images and `/channels/*.json`, is served
directly by Cloudflare's asset layer without running any Worker code.

### Discord preview

Discord shows square images well, while other sites crop them. When the
`User-Agent` contains `Discordbot` and the path is `/`, an `HTMLRewriter` swaps
`og:image` and `twitter:image` to `https://tv.studioblr.com/og-square.png` and
sets `og:image:height` to `1200`. Everyone else gets the 1200×630 `og.png`.

## Bindings

| Binding | Type | Purpose |
| --- | --- | --- |
| `ASSETS` | Static assets (`./dist`) | The built app and channel catalog |
| `RATINGS` | Durable Object namespace (`CountryRatings`) | One object per country |
| `REPORT_LIMITER` | Rate limit, 60 per 60 s | Limits `POST /api/watch` and `/api/health` |
| `READ_LIMITER` | Rate limit, 120 per 60 s | Limits uncached `GET /api/ratings` |
| `VIEWER_SECRET` | Secret | HMAC key for anonymous viewer keys |

## Endpoints

All API responses carry `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin` and
`Cross-Origin-Resource-Policy: same-origin`. Errors have this shape:

```json
{ "error": { "code": "bad_request", "message": "country must be a 2-letter code" } }
```

### `GET /api/geo`

Returns the viewer's country as Cloudflare sees it (`request.cf.country`),
used to choose the starting country.

```json
{ "country": "IN" }
```

`country` is `null` when Cloudflare can't tell. Not cached, not rate limited.

### `GET /api/ratings?country=CC`

Returns one country's popularity and hidden channels:

```json
{
  "minutes": { "ExampleNews.in@SD": 1234, "OtherChannel.in": 56 },
  "failing": ["BrokenChannel.in"]
}
```

- `minutes`: watch minutes per channel id over the recent window (see
  [Durable Object](durable-object.md#ratings)). Channels with none are absent.
- `failing`: channel ids currently hidden for failing to play.

| Status | When |
| --- | --- |
| 200 | Success, `Cache-Control: public, max-age=300` |
| 400 `bad_request` | `country` isn't two uppercase letters |
| 429 `rate_limited` | Over the read limit (only checked on a cache miss) |

**Caching**: responses are stored in the Workers Cache API (`caches.default`)
for **5 minutes**, keyed on the normalized URL
`<origin>/api/ratings?country=CC`. The cache is per Cloudflare data center, so
each location calls a country's Durable Object at most about once every five
minutes. This keeps the Durable Object's load low no matter how many viewers
there are. Ratings can therefore lag by up to five minutes, plus the browser's
own five-minute cache.

The app calls this alongside the country's catalog file and treats any failure
as "no ratings": the lineup then falls back to catalog order.

### `POST /api/watch`

One minute of audible viewing.

```json
{ "id": "ExampleNews.in@SD", "country": "IN" }
```

### `POST /api/health`

Whether a tuned channel played.

```json
{ "id": "ExampleNews.in@SD", "country": "IN", "ok": false }
```

`ok` is true only when it's literally `true`. Anything else counts as a
failure.

**Both report endpoints** return:

| Status | When |
| --- | --- |
| 204 | Accepted, or silently dropped because `VIEWER_SECRET` isn't set (logged with `console.error`) |
| 400 `bad_request` | Body isn't JSON, `id` is empty or over 200 characters, or `country` isn't two uppercase letters |
| 404 `not_found` | The channel id isn't in that country's deployed catalog |
| 429 `rate_limited` | Over the report limit |

Processing order: rate limit, parse and validate the body, check the catalog,
derive the viewer key, then call `watch()` or `health()` on
`env.RATINGS.getByName(country)` over RPC.

Any other `/api/*` path returns 404 `not_found`.

## Rate limiting

Both limiters use Cloudflare's Workers rate limiting binding, keyed on the
viewer's **network** (see below), and counted **per Cloudflare location**, not
globally. A normal viewer sends one watch report a minute plus one health
report per channel tuned, so even fast channel surfing stays well under 60 a
minute.

## Viewer identity and privacy

The API counts viewers without storing IP addresses.

**Network** (`network()`): IPv4 addresses are used as they are. IPv6 addresses
are expanded and cut to their first four groups (the /64), because one
connection can rotate through a whole /64 and would otherwise look like many
viewers. The address comes from `CF-Connecting-IP`.

**Viewer key** (`viewerKey()`):

```text
viewer = hex(first 12 bytes of HMAC-SHA256(VIEWER_SECRET, "<network>:<YYYY-MM-DD UTC>"))
```

- **Keyed**: without the secret, nobody can rebuild the mapping by hashing all
  four billion IPv4 addresses.
- **Daily rotating**: the date is part of the input, so a key can't be linked
  to the same viewer from one UTC day to the next.
- **Truncated** to 96 bits, plenty to avoid collisions at this scale.

The imported HMAC key is cached in a module-level promise, so each isolate
imports it once.

The rate limiters use the raw network string as their key. It goes to
Cloudflare's rate limiter only and is never stored by the app.

## Catalog validation

The Worker won't write ratings for channels that don't exist, so nobody can
fill a Durable Object with junk ids. `catalogIds()` fetches
`/channels/<CC>.json` through the `ASSETS` binding and keeps a `Set` of ids
**per isolate**, in a `Map` of promises so concurrent requests share one fetch.

- A network error drops the cache entry so the next request retries.
- A non-200 (unknown country) caches an empty set, so every report for that
  country gets a 404.
- Each deploy starts new isolates, so the sets always match the deployed
  catalog.

## Local development

`vite.config.ts` proxies `/api` from the Vite dev server (port 4321) to
`http://localhost:8787`, where `pnpm --filter @studioblr/tv dev:worker` runs
the Worker and Durable Object locally. See
[Development and deployment](development.md).
