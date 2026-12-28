# Streaming and playback

Video never passes through Studio BLR's servers. The browser fetches HLS
playlists and segments directly from each broadcaster's CDN. All the logic
lives in `TvVideo` and `TV` in
[`tv/src/components/Tv.tsx`](../../tv/src/components/Tv.tsx).

## The channel object

Everything the player needs comes from the catalog (see
[Channel catalog](channel-catalog.md)), typed in
[`tv/src/lib/channels.ts`](../../tv/src/lib/channels.ts):

```ts
type Channel = {
  id: string;          // "channelId" or "channelId@feedId"
  name: string;
  src: string;         // best stream
  alts?: string[];     // up to 3 backups, tried in order
  country?: string;    // ISO alpha-2
  logo?: string;
  categories?: string[];
  quality?: string;
  labels?: string[];
  source?: "iptv-org"; // only catalog channels report watch time and health
};
```

A channel can also come from the address bar: `?url=<https stream>` plays any
HLS or video URL as its own channel, with id `url:<href>` and no `source`, so it
never reports anything to the API.

## Tuning a channel

`TvVideo` is rendered with `key={channel.id}`, so every channel change mounts a
fresh player with fresh state. Swapping the TV set (CRT ↔ flatscreen) doesn't
restart the stream: every set keeps the screen as the same keyed element.

For each stream it tries (`src`, then each of `alts`), the player:

1. Reports the signal as `"tuning"`.
2. Starts a **15 second** timeout (`TUNING_TIMEOUT_MS`). A live stream that
   never starts is treated as dead air.
3. Chooses how to play it:
   - **HLS (`.m3u8`) on a browser without native HLS**: dynamically imports
     `hls.js/light`, the build without subtitles and alternate audio, so the
     player costs nothing until it's needed. `Hls.isSupported()` must be true
     (it needs Media Source Extensions), and any **fatal** hls.js error counts
     as a failure.
   - **HLS on Safari / iOS** (`canPlayType("application/vnd.apple.mpegurl")`)
     or **any non-HLS URL**: sets `video.src` directly and lets the browser
     play it.
4. Waits for either the video's `playing` event (success) or an `error` event,
   a fatal hls.js error or the timeout (failure).

```mermaid
stateDiagram-v2
  [*] --> Tuning
  Tuning --> Playing: "playing" event
  Tuning --> NextStream: error, fatal hls.js error, or 15 s timeout
  NextStream --> Tuning: more alts left
  NextStream --> NoSignal: last stream failed
  Playing --> [*]: report health ok=true
  NoSignal --> [*]: report health ok=false
```

On failure with backups left, `attempt` is bumped and the effect re-runs with
the next URL. When the last one fails, the screen shows **No signal** in the
centre for 4 seconds, then that caption bounces around the glass the way older
sets did.

Cleanup on every change (new stream, unmount) cancels pending work, destroys
the hls.js instance, removes `src` and calls `video.load()` so the old stream's
network connections close.

The `<video>` uses `object-fit: contain` for landscape video and `cover` for
portrait, decided from `videoWidth`/`videoHeight` once metadata loads.

## Health reports

Each tuned channel sends exactly **one** health report (guarded by a ref that
survives backup attempts):

- `ok: true` as soon as any of its streams starts playing.
- `ok: false` only after every stream has failed.

These go to `POST /api/health`. Three different viewers failing within a day
hides the channel for three days; see
[Ratings Durable Object](durable-object.md#stream-health).

## Watch minutes

`TV` counts a minute only when the channel is genuinely being watched:

```ts
const audible = sound && interacted && volume > 0;
const watching = power && signal === "ok" && audible;
```

While `watching` is true, an interval fires every 60 seconds and, if the tab is
visible (`document.visibilityState === "visible"`), sends `POST /api/watch`.
The first minute is reported only after a full minute on the channel, so
channel surfing doesn't count. Muted, powered-off, hidden or failed channels
earn nothing.

## Sending reports

`report()` in `channels.ts` uses `navigator.sendBeacon` with a JSON blob, which
survives the page closing. If the beacon is refused it falls back to
`fetch(..., { keepalive: true })`. Errors are ignored: reporting must never
affect playback.

## Autoplay and audio

Browsers block autoplay with sound until the user interacts with the page, so:

- The `<video>` always starts `muted` with `autoPlay` and `playsInline` (the
  latter keeps iOS from going fullscreen).
- `$interacted` (in [`tv-store.ts`](../../tv/src/lib/tv-store.ts)) flips to
  true on the first `pointerdown` or `keydown`. Only then can the video be
  unmuted.
- `play()` catches a refused `video.play()`: if it was trying with sound, it
  mutes and tries again, so there's at least a picture.
- Power off pauses the video; power on plays it.

**Volume** is 16 detents from 0 to 1. The video's volume is set to
`volume * volume`, because loudness is perceived on a curve and squaring makes
each detent sound like an even step. iOS ignores `video.volume`; its hardware
buttons own the volume.

## Fullscreen

`toggleFullscreen()` fullscreens the registered screen element (double-click
the screen, press `F`, or the fullscreen key). iOS Safari only allows the video
element itself to go fullscreen, so it falls back to `webkitEnterFullscreen()`.
Powering off exits fullscreen.

## Browser security policy

[`tv/public/_headers`](../../tv/public/_headers) sets a Content Security
Policy that the player depends on:

- `media-src 'self' https: blob:`: any https stream, plus the `blob:` URLs
  hls.js uses for Media Source Extensions.
- `connect-src 'self' https:`: hls.js fetches playlists and segments with
  XHR/fetch, so these must be allowed for any https host.
- `worker-src 'self' blob:`: hls.js can transmux in a Web Worker.
- `upgrade-insecure-requests`: why `http://` streams are excluded at import
  time.

Because hls.js fetches segments with XHR, the **broadcaster must send CORS
headers**. Safari's native HLS doesn't need them, so a stream can work on
Safari and fail elsewhere. That's one reason the health system counts distinct
viewers rather than reacting to a single failure.

## Common reasons a channel shows "No signal"

- The broadcaster's stream is down or has moved (the catalog is at most a day
  old once the daily redeploy is running).
- It's geo-blocked outside its country (these are ranked last).
- The stream lacks CORS headers, so hls.js can't fetch it (works only on
  Safari).
- It's not 24/7 and is currently off air.
