# Frontend

The app is a Vite + React 19 single-page app in [`tv/src/`](../../tv/src/),
styled with Sass CSS modules. There's no router: the address bar's query string
is the only route.

## Layout

[`App.tsx`](../../tv/src/App.tsx) draws a room: a wall and floor, a lamp that
switches between light and dark, a wall map, the TV on a stage, the TV Guide,
and the remote in a side panel.

```text
<TvProvider>                      lib/tv-context.tsx: country, lineup, channel, highlight
  <main scene>
    wall / floor / light / grain  decorative layers
    <WorldClock/>                 components/WorldClock.tsx: map, day/night, local time
    <Lamp/>                       room light switch (data-room="light" | "dark")
    <TV/>                         components/Tv.tsx: the set and the player
    <TvGuide/>                    components/TvGuide.tsx: ⌘K search, dialog or sheet
    <SidePanel/>                  components/SidePanel.tsx: holds <Remote/>
```

| Module | Role |
| --- | --- |
| [`lib/tv-context.tsx`](../../tv/src/lib/tv-context.tsx) | What's on air: country, lineup, channel, and what the remote and guide highlight |
| [`lib/tv-store.ts`](../../tv/src/lib/tv-store.ts) | The set's own state: power, sound, volume, which set, guide open, fullscreen |
| [`lib/channels.ts`](../../tv/src/lib/channels.ts) | Channel type, catalog and API fetches, report beacons, country helpers |
| [`lib/url-state.ts`](../../tv/src/lib/url-state.ts) | Reading and writing the query string |
| [`lib/crt-sound.ts`](../../tv/src/lib/crt-sound.ts) | Procedural Web Audio sound effects |
| [`lib/use-is-mobile.ts`](../../tv/src/lib/use-is-mobile.ts) | `(max-width: 820px)` media query hook |

## State: two stores, split by job

### `TvProvider`: what's on air

[`tv-context.tsx`](../../tv/src/lib/tv-context.tsx) is a React context and
**the one place** the country, the channel and the highlight change, so the
set, the remote, the guide and the map can't disagree.

```ts
type State = {
  catalog: CatalogCountry[];                  // from /channels/index.json
  country: string;                            // selected country: its lineup is what CH+/CH− step through
  stations: { state: "loading" } | { state: "ready"; channels } | { state: "error"; message };
  channel: Channel | null;                    // on air
  browsing: { view: "countries" | "channels"; id: string | null }; // shared highlight
};
```

Derived values: `lineup` (the ready channels, else empty) and `focusCountry`
(the country being browsed in the countries list, else the selected one). The
map follows `focusCountry`.

Actions:

| Action | What it does |
| --- | --- |
| `selectCountry(code, { channelId?, tuneIn? })` | Loads the country's lineup, then tunes `channelId` if given and present, otherwise its most watched channel (unless something from that country is already on) |
| `tune(channel)` | Puts a channel on air; loads its country if different; updates the URL; moves the highlight; plays the channel-change click |
| `step(delta)` | Next or previous channel in the lineup, wrapping around |
| `browse(view, id?)` / `highlight(id)` | Moves the shared highlight |

Actions are created once and read and write through a `live` ref rather than
closed-over state, so a chain of actions in one event (select a country, then
tune in it) always sees the latest state. Country loads use an
`AbortController`: picking another country cancels the previous request, and a
late response is ignored.

#### Start-up

1. Read `?country`, `?channel` and `?url` (see [URL state](#url-state)). A
   `?url=` stream goes on air immediately.
2. Fetch `/channels/index.json` and `/api/geo` in parallel. Each failure is
   tolerated.
3. Choose the country: the URL's, else the viewer's, else `IN`, else the
   first in the catalog.
4. `selectCountry(country, { channelId, tuneIn: !custom })`.

#### Loading a country

`fetchCountryChannels()` in [`channels.ts`](../../tv/src/lib/channels.ts)
fetches the catalog file and `/api/ratings` in parallel, then:

1. Drops channels in `ratings.failing`.
2. Sorts by `ratings.minutes` (most watched first), with catalog order as the
   tiebreak.
3. Stamps each with `country` and `source: "iptv-org"`.

If the ratings request fails the lineup still loads, just in catalog order. A
404 for the country file gives an empty lineup.

Channel numbers (`CH 07` on the on-screen display) are simply the 1-based
position in this sorted lineup, so they change as popularity changes.

### `tv-store`: the set itself

[`tv-store.ts`](../../tv/src/lib/tv-store.ts) uses
[nanostores](https://github.com/nanostores/nanostores) atoms, read in
components with `useStore`. It holds state that belongs to the hardware rather
than the broadcast:

| Atom | Persisted as | Notes |
| --- | --- | --- |
| `$power` | — | Power off pauses video and exits fullscreen |
| `$sound` | `tv:sound` | `"on"`/`"off"`; also gates sound effects |
| `$volume` | `tv:volume` | 0–1 in 16 steps, default 12/16 |
| `$muted` | — | Computed: sound off or volume 0 |
| `$tvSet` | `tv:set`, `?tv=` | `"console"` (CRT), `"flat"`, `"classic"` (not in the roster) |
| `$hd` | — | Computed: the flatscreen is the "HD" set |
| `$guideOpen` | — | TV Guide open |
| `$interacted` | — | First pointer or key press; unlocks audio |
| `$volumeTouched` | — | Bumped per volume press to show the volume HUD |

`initClient()` runs once and restores preferences, migrates the old `tv:hd`
key into the flatscreen set, and mirrors the set onto
`<html data-tv-set>` and `<html data-picture="hd|crt">` so the room's CSS can
lay itself out around it. The HD key toggles between the flatscreen and the
last tube set (`tv:tube`).

Mute remembers the level, so unmuting restores it. Turning the volume up while
muted turns sound back on, as on a Mac.

## URL state

[`url-state.ts`](../../tv/src/lib/url-state.ts). The URL is updated with
`history.replaceState`, so changing channels never adds history entries.

| Param | Example | Meaning |
| --- | --- | --- |
| `country` | `?country=JP` | Starting country (case-insensitive) |
| `channel` | `&channel=NHKGeneral.jp@Tokyo` | Starting channel id, if it's in that country's lineup |
| `url` | `?url=https://…/live.m3u8` | Play any http(s) stream as a custom channel (named after its hostname) |
| `tv` | `&tv=crt` / `flat` / `classic` | Which set to show (`console` and `flatscreen` also accepted) |

## The TV sets

`TvFrame` in [`Tv.tsx`](../../tv/src/components/Tv.tsx) renders one of three
cabinets around the same keyed screen element, so switching sets never
interrupts playback. A new set slides in with a short Web Animations API
animation (skipped for `prefers-reduced-motion`).

- **`console` (CRT)**: the default. Bottom pedestal with mute, a volume rocker,
  fullscreen, CH −/+, a Guide key with its shortcut, and power.
- **`flat` (Flatscreen)**: the "HD" set. A clean picture with no scanlines, and
  small keys on the chin.
- **`classic`**: still renders (a PNG cabinet) but isn't in `TV_SETS`, so it
  can only be reached with `?tv=classic`.

`CrtScreen` layers the picture with a power-on/off "beam" animation,
scanlines, a vignette and glass. It also contains an SVG
`feDisplacementMap` barrel-distortion filter (`createBulgeMap`), but the
filter is **currently inert**: its `size` state starts at `{ w: 0, h: 0 }` and
is never updated, so `ready` is always false and the filter isn't applied.

The on-screen display (`CH 07  Channel Name`, or `EXT` for a `?url=` channel)
shows for 3.5 s after each channel change or power toggle. The volume HUD shows
for 1.4 s after each volume press.

The player itself (`TvVideo`) is documented in
[Streaming and playback](streaming.md).

## Remote

[`Remote.tsx`](../../tv/src/components/Remote.tsx), hosted by
[`SidePanel.tsx`](../../tv/src/components/SidePanel.tsx), is an iPod-style
remote with an LCD list (5 visible rows) and a click wheel. It has two lists,
**countries** and **stations**, which share the `browsing` highlight with the
TV Guide.

- The wheel scrolls one row per 22° of travel, with a detent tick sound. A
  press that moves less than 8° is a tap on the wheel's up, down, left or right
  section. Mouse and trackpad wheel scrolling move one row per 30 px.
- Buttons act on press rather than release, and repeat while held (380 ms
  delay, then every 90 ms), like hardware keys.
- Typing a letter while the list is focused jumps to the next row starting
  with it.
- **Desktop**: the remote lies on the floor beside the set. Picking it up
  brings it close and upright. Escape or a click on the room puts it back.
- **Mobile**: it lives in a [vaul](https://vaul.emilkowal.ski/) bottom sheet
  that never closes. At rest only its top shows; drag or tap to raise it.

## TV Guide

[`TvGuide.tsx`](../../tv/src/components/TvGuide.tsx) is a command palette for
channels.

- Toggle with **⌘K / Ctrl K** or the Guide key; Escape closes it on desktop.
- Searching matches channel name, quality, category and labels. With a query
  it also offers TV sets and up to 6 other countries.
- Category chips show the country's top 10 categories.
- Arrow keys move through results; Enter picks one.
- Desktop shows a dialog; mobile shows a vaul sheet with tabs for the remote's
  two lists, each with its own search.

## World map

[`WorldClock.tsx`](../../tv/src/components/WorldClock.tsx) draws a vintage
classroom wall map with `d3-geo` and `world-atlas` TopoJSON:

- A Miller cylindrical projection cropped to 84°N–56°S, with a
  "railroad" degree border and five political-map tints so no two neighbours
  share a colour. Borders are drawn as they were printed around 2003.
- The day/night terminator, from the subsolar point (NOAA's low-precision
  solar equations), redrawn every 15 seconds.
- The focused country highlighted with a pin on its largest polygon (so
  overseas territories don't pull it out to sea), plus its local time from
  `Intl.Locale#getTimeZones` next to the viewer's own.
- It follows `focusCountry`, so scrolling the countries list on the remote
  moves the map before anything is tuned.

## Sounds

[`crt-sound.ts`](../../tv/src/lib/crt-sound.ts) synthesizes every effect
with the Web Audio API; there are no audio files. It models a PAL set on
Indian 50 Hz mains:

| Effect | Built from |
| --- | --- |
| Power on | Switch click, then a degauss: a 50 Hz sawtooth hum through a falling low-pass, a wobbling "bwang", and random warm-up creaks over the next 7 s |
| Power off | Switch click |
| Channel change | Relay tick (band-passed noise) |
| Volume step | Tick whose pitch and level rise with the volume |
| Wheel detent, lamp | Ticks and clicks |

Effects play only when sound is on and `prefers-reduced-motion` isn't set.
`silence()` stops anything scheduled when sound is turned off or the TV
unmounts.

## Keyboard shortcuts

Handled in `TV`. They're ignored while typing, while the guide is open, inside
the remote's list, and when ⌘, Ctrl or Alt is held. Only the volume keys repeat
when held.

| Key | Action |
| --- | --- |
| `L` / `H` | Next / previous channel |
| `K` / `J` | Volume up / down |
| `M` | Mute |
| `F` | Fullscreen |
| `⌘K` / `Ctrl K` | TV Guide |

## Room lighting

The lamp toggles `<html data-room="light|dark">` and saves `tv:room`. An inline
script in [`index.html`](../../tv/index.html) applies it before first paint to
avoid a flash, defaulting to the system appearance. If the system appearance
changes, the saved choice is cleared and the room follows the system again.

The inline scripts are allowed by their SHA-256 hashes in the CSP in
[`public/_headers`](../../tv/public/_headers). **If you edit an inline script
in `index.html`, update its hash there**, or the browser will block it.
