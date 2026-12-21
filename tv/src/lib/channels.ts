import countries from "i18n-iso-countries";

export type Channel = {
  id: string;
  name: string;
  src: string;
  /** ISO 3166-1 alpha-2 code of the country the station broadcasts from. */
  country?: string;
  /** Backup streams for the same channel, tried in order. */
  alts?: string[];
  logo?: string;
  categories?: string[];
  quality?: string;
  labels?: string[];
  /** Catalog channels report watch time and stream health. */
  source?: "iptv-org";
};

export const isHls = (src: string) => /\.m3u8(\?|#|$)/i.test(src);

const regionNames =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function countryName(code?: string) {
  if (!code) return "Unknown";
  return regionNames?.of(code) ?? code;
}

export function countryFlag(code?: string) {
  if (!code || code.length !== 2) return "";
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

/** ISO 3166-1 numeric code, as used by world-atlas feature ids. */
export function countryNumeric(code?: string) {
  return code ? countries.alpha2ToNumeric(code) : undefined;
}

export function countryTimeZone(code?: string) {
  if (!code) return undefined;
  try {
    const locale = new Intl.Locale(`und-${code}`) as Intl.Locale & {
      getTimeZones?: () => string[];
      timeZones?: string[];
    };
    return (locale.getTimeZones?.() ?? locale.timeZones)?.[0];
  } catch {
    return undefined;
  }
}

export type CatalogCountry = {
  code: string;
  name: string;
  flag: string;
  channels: number;
};

type CatalogFile = {
  country: string;
  channels: Omit<Channel, "country" | "source">[];
};

type Ratings = { minutes: Record<string, number>; failing: string[] };

export async function fetchCatalogIndex(signal?: AbortSignal) {
  const response = await fetch("/channels/index.json", { signal });
  if (!response.ok) throw new Error(`Catalog index failed (${response.status})`);
  const index: { countries: CatalogCountry[] } = await response.json();
  return index.countries;
}

async function fetchRatings(country: string, signal?: AbortSignal) {
  try {
    const response = await fetch(`/api/ratings?country=${country}`, { signal });
    if (response.ok) return (await response.json()) as Ratings;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
  }
  return null;
}

/**
 * A country's channels, most watched first. Streams viewers keep failing to
 * play are left out until they've had time to recover.
 */
export async function fetchCountryChannels(code: string, signal?: AbortSignal) {
  const [response, ratings] = await Promise.all([
    fetch(`/channels/${code}.json`, { signal }),
    fetchRatings(code, signal),
  ]);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  const file: CatalogFile = await response.json();
  const failing = new Set(ratings?.failing);
  const minutes = ratings?.minutes ?? {};
  return file.channels
    .filter((channel) => !failing.has(channel.id))
    .map((channel, order) => ({ channel, order, watched: minutes[channel.id] ?? 0 }))
    .sort((a, b) => b.watched - a.watched || a.order - b.order)
    .map(({ channel }): Channel => ({
      ...channel,
      country: file.country,
      source: "iptv-org",
    }));
}

export async function fetchViewerCountry() {
  try {
    const response = await fetch("/api/geo");
    if (!response.ok) return null;
    const { country } = (await response.json()) as { country: string | null };
    return country;
  } catch {
    return null;
  }
}

function report(path: string, body: object) {
  const payload = JSON.stringify(body);
  if (navigator.sendBeacon?.(path, new Blob([payload], { type: "application/json" }))) {
    return;
  }
  void fetch(path, {
    method: "POST",
    body: payload,
    headers: { "Content-Type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}

export function reportWatchMinute(channel: Channel) {
  if (channel.source !== "iptv-org" || !channel.country) return;
  report("/api/watch", { id: channel.id, country: channel.country });
}

export function reportHealth(channel: Channel, ok: boolean) {
  if (channel.source !== "iptv-org" || !channel.country) return;
  report("/api/health", { id: channel.id, country: channel.country, ok });
}
