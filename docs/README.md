# Studio BLR docs

In-depth documentation for the projects in this monorepo. Each package's own
`README.md` covers the quick commands; these pages explain how things work.

## World TV (`tv/`, [tv.studioblr.com](https://tv.studioblr.com))

| Page                                            | What it covers                                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| [Overview and architecture](tv/README.md)       | What the app is, the moving parts, and how a request flows through them       |
| [Channel catalog](tv/channel-catalog.md)        | How iptv-org data becomes the per-country JSON files the app loads            |
| [Streaming and playback](tv/streaming.md)       | How a channel is tuned: HLS, hls.js, backups, timeouts, autoplay and audio    |
| [Worker and HTTP API](tv/worker-api.md)         | The Cloudflare Worker, its routes, validation, caching and rate limits        |
| [Ratings Durable Object](tv/durable-object.md)  | `CountryRatings`: watch minutes, stream health, hiding dead channels, privacy |
| [Frontend](tv/frontend.md)                      | React state, the TV sets, remote, guide, world map, sounds and URL state      |
| [Development and deployment](tv/development.md) | Running locally, secrets, building, deploying and the CI workflow             |
