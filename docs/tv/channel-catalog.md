# Channel catalog

The channel list isn't fetched from iptv-org at runtime. The full iptv-org
dataset is about 26 MB of JSON, far too much for a browser, so
[`tv/scripts/import-channels.mjs`](../../tv/scripts/import-channels.mjs) joins
and filters it once at build time and writes small per-country files into
`tv/public/channels/`. Vite copies them into `dist/`, and they're served as
static assets.

`tv/public/channels/` is generated and git-ignored.

## When it runs

The importer runs before `pnpm dev`, `pnpm build` (and so `deploy`,
`dev:worker` and `preview`). To keep builds fast it skips itself if
`public/channels/index.json` is less than **20 hours** old. Force a refresh
with:

```sh
pnpm --filter @studioblr/tv channels   # runs the script with --force
```

Because the catalog is baked into the build, channels only change when the
site is redeployed. The (not yet enabled) GitHub Actions workflow redeploys
daily for exactly this reason; see [Development and deployment](development.md).

## Inputs

Six files from `https://iptv-org.github.io/api`, downloaded in parallel. Each
download is retried up to 3 times with a growing delay (1 s, then 2 s).

| File | Used for |
| --- | --- |
| `channels.json` | Channel name, country, categories, `is_nsfw`, `closed` |
| `feeds.json` | Regional or timeshift variants of a channel (e.g. "East", "+1") |
| `streams.json` | The actual stream URLs, with quality, labels, referrer and user-agent requirements |
| `logos.json` | Channel logos, optionally per feed |
| `blocklist.json` | Channels removed at the copyright holder's request |
| `countries.json` | Country names and flag emoji for the index |

## Which streams are kept

A stream survives only if a browser can actually play it (`playable()`):

- It belongs to a channel.
- It needs no custom `Referer` or `User-Agent`. Browsers can't set these on
  media requests.
- Its URL is `https://`. An `http://` stream would be blocked as mixed content
  on an https page (the CSP also sets `upgrade-insecure-requests`).
- It isn't MPEG-DASH (`.mpd`). The player only handles HLS and plain video
  files.

Then the channel itself must have a country, not be NSFW, not be closed, and
not be on the blocklist.

## Grouping and ranking

Streams are grouped by **channel and feed**: the key is `channelId@feedId` when
the stream names a feed, otherwise just `channelId`. That key becomes the
channel `id` used everywhere else: in the URL, in ratings and in health
reports.

Within a group, streams are sorted by `rank()`:

1. Penalty first, lower wins: `Geo-blocked` costs 2, `Not 24/7` costs 1.
2. Then resolution, highest first (`1080p` beats `720p`).

The best stream becomes `src`. Up to **3** runners-up become `alts`, the
backups the player tries if `src` fails (see [Streaming](streaming.md)).

Other details:

- **Name**: a non-main feed with a name gets it appended, e.g.
  `"Channel Name East"`.
- **Labels**: the best stream's labels, except `Not 24/7` is dropped when the
  channel has other streams to fall back on.
- **Logo**: the in-use logo for that feed, else the channel's general logo,
  else any logo.
- **Country**: iptv-org's `UK` is mapped to ISO `GB`; everything else is
  already ISO 3166-1 alpha-2.

Each country's list is sorted with geo-blocked channels last, then
alphabetically. This is the lineup order the set and remote use. The Guide's
Popular list uses it as the tiebreak for channels with equal watch minutes.

## Output

`public/channels/index.json`, the country list shown in the remote and guide:

```json
{
  "source": "iptv-org",
  "updated": "2026-12-23T07:20:00.000Z",
  "countries": [
    { "code": "IN", "name": "India", "flag": "🇮🇳", "channels": 312 }
  ]
}
```

`public/channels/<CC>.json`, one per country:

```json
{
  "country": "IN",
  "updated": "2026-12-23T07:20:00.000Z",
  "channels": [
    {
      "id": "ExampleNews.in@SD",
      "name": "Example News",
      "src": "https://example.com/live/index.m3u8",
      "alts": ["https://backup.example.com/live.m3u8"],
      "quality": "720p",
      "labels": ["Geo-blocked"],
      "categories": ["news"],
      "logo": "https://example.com/logo.png"
    }
  ]
}
```

Optional fields are left out when empty, to keep the files small.

## Who else reads these files

The Worker reads `/channels/<CC>.json` from its own asset binding to check that
a reported channel id really exists before it writes anything to a Durable
Object. See [Worker and HTTP API](worker-api.md#catalog-validation).
