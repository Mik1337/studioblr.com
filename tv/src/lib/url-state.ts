import type { Channel } from "./channels";

// The address bar is the app's only route: ?country=IN&channel=<id> for a
// catalogue channel, or ?url=<stream> for any HLS or video link.

export type UrlTarget = {
  country: string | null;
  channelId: string | null;
  /** A stream passed as ?url=, played as its own channel. */
  custom: Channel | null;
};

export function readUrlTarget(): UrlTarget {
  const params = new URLSearchParams(window.location.search);
  const country = params.get("country")?.toUpperCase() || null;
  const channelId = params.get("channel") || null;
  const rawUrl = params.get("url");
  let custom: Channel | null = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (/^https?:$/.test(parsed.protocol)) {
        custom = {
          id: `url:${parsed.href}`,
          name: parsed.hostname,
          src: parsed.href,
          country: country ?? undefined,
        };
      }
    } catch {
      // Ignore malformed url query params.
    }
  }
  return { country, channelId, custom };
}

export function readUrlTvSet(): "console" | "flat" | "classic" | null {
  const raw = new URLSearchParams(window.location.search).get("tv")?.toLowerCase();
  if (raw === "crt" || raw === "console") return "console";
  if (raw === "flat" || raw === "flatscreen") return "flat";
  if (raw === "classic") return "classic";
  return null;
}

export function writeUrlTvSet(id: "console" | "flat" | "classic") {
  const url = new URL(window.location.href);
  url.searchParams.set("tv", id === "console" ? "crt" : id);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, "", next);
}

/** Puts the channel on air into the address bar, without adding history. */
export function writeUrlTarget(channel: Channel) {
  const url = new URL(window.location.href);
  const custom = channel.id.startsWith("url:");
  url.searchParams.delete(custom ? "channel" : "url");
  if (custom) url.searchParams.set("url", channel.src);
  if (channel.country) url.searchParams.set("country", channel.country);
  else url.searchParams.delete("country");
  if (!custom) url.searchParams.set("channel", channel.id);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, "", next);
}
