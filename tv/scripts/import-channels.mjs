// Builds per-country channel catalogs from the iptv-org API.
//
// The full catalog is ~26 MB of JSON, so it's joined and filtered here once
// and written to public/channels/<CC>.json for the browser to load on demand.
// Runs before every build; pass --force to refresh a recent import.

import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const API = "https://iptv-org.github.io/api";
const OUT = fileURLToPath(new URL("../public/channels/", import.meta.url));
const INDEX = `${OUT}index.json`;
const MAX_AGE_MS = 20 * 60 * 60 * 1000;
const MAX_ALTERNATES = 3;

// iptv-org uses UK for the United Kingdom; everything else is ISO 3166-1.
const toIso = (code) => (code === "UK" ? "GB" : code);

async function fresh() {
  if (process.argv.includes("--force")) return false;
  try {
    return Date.now() - (await stat(INDEX)).mtimeMs < MAX_AGE_MS;
  } catch {
    return false;
  }
}

async function load(name, attempt = 1) {
  try {
    const response = await fetch(`${API}/${name}.json`);
    if (!response.ok) throw new Error(`${name}.json: HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    return load(name, attempt + 1);
  }
}

// Browsers can't send custom Referer or User-Agent headers, can't load
// http:// media on an https page, and hls.js doesn't play DASH.
function playable(stream) {
  return (
    stream.channel &&
    !stream.referrer &&
    !stream.user_agent &&
    stream.url.startsWith("https://") &&
    !/\.mpd(\?|$)/i.test(stream.url)
  );
}

const resolution = (quality) => Number.parseInt(quality ?? "", 10) || 0;

// Streams that are always on and not geo-blocked first, then sharpest.
function rank(a, b) {
  const penalty = (s) =>
    (s.labels.includes("Geo-blocked") ? 2 : 0) +
    (s.labels.includes("Not 24/7") ? 1 : 0);
  return penalty(a) - penalty(b) || resolution(b.quality) - resolution(a.quality);
}

function pickLogo(logos, feed) {
  const usable = logos.filter((logo) => logo.in_use !== false);
  return (
    usable.find((logo) => logo.feed === feed) ??
    usable.find((logo) => !logo.feed) ??
    usable[0]
  )?.url;
}

async function main() {
  if (await fresh()) {
    console.log("channels: catalog is recent, skipping import (use --force)");
    return;
  }

  console.log("channels: downloading iptv-org catalog…");
  const [channels, feeds, streams, logos, blocklist, countries] =
    await Promise.all(
      ["channels", "feeds", "streams", "logos", "blocklist", "countries"].map(
        (name) => load(name),
      ),
    );

  const channelById = new Map(channels.map((c) => [c.id, c]));
  const feedByKey = new Map(feeds.map((f) => [`${f.channel}@${f.id}`, f]));
  const blocked = new Set(blocklist.map((b) => b.channel));
  const logosByChannel = Map.groupBy(logos, (logo) => logo.channel);

  const groups = new Map();
  for (const stream of streams) {
    if (!playable(stream)) continue;
    const channel = channelById.get(stream.channel);
    if (!channel?.country || channel.is_nsfw || channel.closed) continue;
    if (blocked.has(channel.id)) continue;
    const key = stream.feed ? `${channel.id}@${stream.feed}` : channel.id;
    if (!groups.has(key)) groups.set(key, { key, channel, streams: [] });
    groups.get(key).streams.push(stream);
  }

  const byCountry = new Map();
  for (const { key, channel, streams: list } of groups.values()) {
    list.sort(rank);
    const [best, ...rest] = list;
    const feed = feedByKey.get(key);
    const name =
      feed && !feed.is_main && feed.name ? `${channel.name} ${feed.name}` : channel.name;
    const labels = best.labels.filter((label) => label !== "Not 24/7" || list.length === 1);
    const country = toIso(channel.country);
    const logo = pickLogo(logosByChannel.get(channel.id) ?? [], feed?.id);
    const entry = {
      id: key,
      name,
      src: best.url,
      ...(rest.length && {
        alts: rest.slice(0, MAX_ALTERNATES).map((s) => s.url),
      }),
      ...(best.quality && { quality: best.quality }),
      ...(labels.length && { labels }),
      ...(channel.categories.length && { categories: channel.categories }),
      ...(logo && { logo }),
    };
    if (!byCountry.has(country)) byCountry.set(country, []);
    byCountry.get(country).push(entry);
  }

  const updated = new Date().toISOString();
  const names = new Map(countries.map((c) => [toIso(c.code), c]));

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const index = [];
  for (const [country, list] of byCountry) {
    list.sort(
      (a, b) =>
        Number(a.labels?.includes("Geo-blocked") ?? false) -
          Number(b.labels?.includes("Geo-blocked") ?? false) ||
        a.name.localeCompare(b.name),
    );
    await writeFile(
      `${OUT}${country}.json`,
      JSON.stringify({ country, updated, channels: list }),
    );
    index.push({
      code: country,
      name: names.get(country)?.name ?? country,
      flag: names.get(country)?.flag ?? "",
      channels: list.length,
    });
  }
  index.sort((a, b) => a.name.localeCompare(b.name));
  await writeFile(
    INDEX,
    JSON.stringify({ source: "iptv-org", updated, countries: index }),
  );

  const total = index.reduce((sum, c) => sum + c.channels, 0);
  console.log(
    `channels: wrote ${total} channels across ${index.length} countries (${(await readdir(OUT)).length} files)`,
  );
}

main().catch((error) => {
  console.error("channels: import failed:", error);
  process.exitCode = 1;
});
