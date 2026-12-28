# Ratings Durable Object

[`tv/worker/ratings.ts`](../../tv/worker/ratings.ts) defines `CountryRatings`,
a SQLite-backed Durable Object that stores two kinds of data for **one
country**:

- **Watch minutes** per channel per day, which order the Guide's Popular list.
- **Stream failures** per channel per viewer, which hide channels that won't
  play.

## One object per country

The Worker addresses objects by country code:

```ts
const stub = env.RATINGS.getByName(report.country); // e.g. "IN"
await stub.watch(id, viewer);
```

`getByName` turns the name into a stable Durable Object id, so every request
for `IN`, from anywhere in the world, reaches the same single instance. That
gives each country:

- **Serialized writes**: one instance handles its requests one at a time, so
  counters can't race.
- **Natural sharding**: load is spread across about 100+ countries, and each
  object only ever holds its own country's channels.
- **Small, fast queries**: tables only contain one country's rows.

The Worker calls the object's methods directly over **RPC** (`stub.watch()`,
`stub.health()`, `stub.ratings()`). The class extends `DurableObject` from
`cloudflare:workers`, so there's no `fetch` handler or hand-made routing
inside the object.

## Configuration

From [`tv/wrangler.jsonc`](../../tv/wrangler.jsonc):

```jsonc
"durable_objects": {
  "bindings": [{ "name": "RATINGS", "class_name": "CountryRatings" }]
},
"migrations": [
  { "tag": "v1", "new_sqlite_classes": ["ChatRoom", "CountryRatings"] },
  { "tag": "v2", "deleted_classes": ["ChatRoom"] }
]
```

- `new_sqlite_classes` makes `CountryRatings` use the SQLite storage backend,
  which is what makes `ctx.storage.sql` available.
- `ChatRoom` was an earlier Durable Object that has been removed. Migration
  `v2` deleted it (and its data). **Never edit or remove existing migration
  entries.** Add a new tagged entry for any future class change.
- The class must be exported from the Worker's entry module, which
  `index.ts` does with `export { CountryRatings } from "./ratings";`.

## Schema

The constructor creates the tables inside `ctx.blockConcurrencyWhile()`, so no
request runs before the schema exists. `CREATE TABLE IF NOT EXISTS` makes it
safe on every start-up.

```sql
-- Watch minutes, one row per channel per UTC day.
CREATE TABLE minutes (
  id      TEXT NOT NULL,        -- channel id
  day     TEXT NOT NULL,        -- "YYYY-MM-DD" (UTC)
  minutes INTEGER NOT NULL,
  PRIMARY KEY (id, day)
);

-- Latest failure per channel per viewer.
CREATE TABLE failures (
  id     TEXT NOT NULL,
  viewer TEXT NOT NULL,         -- daily-rotating viewer key
  at     INTEGER NOT NULL,      -- epoch ms
  PRIMARY KEY (id, viewer)
);

-- Channels currently hidden from the lineup.
CREATE TABLE hidden (
  id    TEXT PRIMARY KEY,
  until INTEGER NOT NULL        -- epoch ms
);

-- Dedupe keys: "has this viewer already counted for this window?"
CREATE TABLE seen (
  key TEXT PRIMARY KEY,
  at  INTEGER NOT NULL
);
```

The constructor also runs `DROP TABLE IF EXISTS health`, cleaning up a table
from an older design.

## Constants

| Constant | Value | Meaning |
| --- | --- | --- |
| `RATING_DAYS` | 7 | Days of minutes summed for the ranking |
| `KEEP_DAYS` | 30 | Days of minutes kept before cleanup |
| `FAILURES_TO_HIDE` | 3 | Distinct viewers failing within a day that hide a channel |
| `HIDE_FOR_MS` | 3 days | How long a hidden channel stays hidden |

## Watch minutes

```ts
async watch(id: string, viewer: string)
```

1. Builds a dedupe key `w:<viewer>:<minute number since epoch>` and tries
   `INSERT OR IGNORE` into `seen`. If the row already existed, this viewer
   already counted this minute, so the call returns without doing anything.
   This caps every viewer at **one minute per minute** across all channels and
   tabs, whatever the client sends.
2. Otherwise upserts `minutes` for `(id, today)`, adding 1.
3. Makes sure the cleanup alarm is scheduled.

## Stream health

```ts
async health(id: string, viewer: string, ok: boolean)
```

- **`ok: true`**: deletes this viewer's failure row for the channel. A viewer
  who can play it takes back their earlier vote against it.
- **`ok: false`**:
  1. Upserts `failures(id, viewer)` with the current time. One row per viewer,
     so repeated failures from one viewer still count once.
  2. Counts the distinct viewers who failed this channel in the last 24 hours.
  3. If that's **3 or more**, upserts `hidden(id)` until now + 3 days and
     deletes the channel's failure rows, so it starts fresh when it comes
     back.
  4. Makes sure the cleanup alarm is scheduled.

Viewer keys rotate every UTC day, so one person can't hide a channel on their
own by reporting it again and again. (Someone watching across UTC midnight
does get a second key, which is an accepted edge case.)

```mermaid
sequenceDiagram
  participant A as Viewer A
  participant B as Viewer B
  participant C as Viewer C
  participant DO as CountryRatings (IN)
  A->>DO: health(ch, A, ok=false)
  Note over DO: failures: A (1 viewer)
  B->>DO: health(ch, B, ok=false)
  Note over DO: failures: A, B (2 viewers)
  C->>DO: health(ch, C, ok=false)
  Note over DO: 3 viewers within 24 h<br/>hidden[ch] = now + 3 days<br/>failures for ch cleared
  Note over DO: ratings().failing now includes ch<br/>until the 3 days are up
```

## Ratings

```ts
async ratings(): Promise<{ minutes: Record<string, number>; failing: string[] }>
```

- `minutes`: `SUM(minutes)` per channel for rows where
  `day >= the UTC date 7 days ago`. Because that cutoff date is included, the
  window covers 8 calendar days: today plus the previous 7.
- `failing`: ids in `hidden` whose `until` is still in the future.

The Guide's Popular list removes `failing` channels and sorts the rest by
`minutes`, falling back to catalog order for ties (see
[Frontend](frontend.md#loading-a-country)). The remote and CH+/CH− keep the
catalog lineup.
The Worker caches this response for 5 minutes per data center, so the object
is rarely asked (see [Worker and HTTP API](worker-api.md#get-apiratingscountrycc)).

## Cleanup alarm

`scheduleCleanup()` sets an alarm 24 hours ahead if none is set. `watch` and
`health` call it, so an object that receives writes cleans up about once a day,
and an idle object sleeps without an alarm. When the alarm fires:

| Table | Deleted |
| --- | --- |
| `seen` | Rows older than 2 hours. Dedupe only needs the current minute. |
| `minutes` | Days older than 30 |
| `failures` | Older than 24 hours, since they no longer count towards hiding |
| `hidden` | Entries whose `until` has passed |

Expired `hidden` rows are already ignored by `ratings()` before the alarm
deletes them, so a channel comes back on time even if cleanup runs late.

## What's stored, and what isn't

No IP addresses, user agents or account data are stored. A viewer appears only
as a truncated HMAC of their network and the UTC date (see
[Worker and HTTP API](worker-api.md#viewer-identity-and-privacy)), and those
rows are deleted within about a day (`failures`) or two hours (`seen`).
`minutes` holds only channel ids, dates and counts.

## Inspecting and debugging

- Observability (logs and traces) is enabled in `wrangler.jsonc`. View it in
  the Cloudflare dashboard under the `studioblr-tv` Worker, or with
  `pnpm --filter @studioblr/tv exec wrangler tail`.
- Locally, `pnpm --filter @studioblr/tv dev:worker` keeps Durable Object state
  in `tv/.wrangler/state/`. Delete that directory to start empty.
- To see a country's current ratings, request
  `https://tv.studioblr.com/api/ratings?country=IN` (remember the 5-minute
  cache).
