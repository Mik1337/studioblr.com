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

export type Ratings = { minutes: Record<string, number>; failing: string[] };

export async function fetchCatalogIndex(signal?: AbortSignal) {
  const response = await fetch("/channels/index.json", { signal });
  if (!response.ok)
    throw new Error(`Catalog index failed (${response.status})`);
  const index: { countries: CatalogCountry[] } = await response.json();
  return index.countries;
}

export async function fetchCountryRatings(country: string, signal?: AbortSignal) {
  try {
    const response = await fetch(`/api/ratings?country=${country}`, { signal });
    if (response.ok) return (await response.json()) as Ratings;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
  }
  return null;
}

/**
 * A country's channels in catalog order. Channel numbers and CH+/CH− follow
 * this list, so it stays put as popularity changes.
 */
export async function fetchCountryChannels(code: string, signal?: AbortSignal) {
  return fetchCatalogChannels(code, signal);
}

/**
 * The same country's channels, most watched first. Streams viewers keep
 * failing to play are left out until they've had time to recover.
 */
export function rankPopular(channels: Channel[], ratings: Ratings | null) {
  if (!ratings) return channels;
  const failing = new Set(ratings.failing);
  const minutes = ratings.minutes;
  return channels
    .filter((channel) => !failing.has(channel.id))
    .map((channel, order) => ({
      channel,
      order,
      watched: minutes[channel.id] ?? 0,
    }))
    .sort((a, b) => b.watched - a.watched || a.order - b.order)
    .map(({ channel }) => channel);
}

function stampCatalogChannels(file: CatalogFile): Channel[] {
  return file.channels.map((channel) => ({
    ...channel,
    country: file.country,
    source: "iptv-org" as const,
  }));
}

async function fetchCatalogChannels(code: string, signal?: AbortSignal) {
  const response = await fetch(`/channels/${code}.json`, { signal });
  if (response.status === 404) return [];
  if (!response.ok)
    throw new Error(`Catalog request failed (${response.status})`);
  return stampCatalogChannels(await response.json());
}

let worldChannels: Channel[] | null = null;
let worldRequest: Promise<Channel[]> | null = null;

/**
 * Every catalog channel, loaded once for Guide search. Popularity sorting and
 * failing-stream hides stay on the per-country Popular list, which still uses ratings.
 */
export function fetchWorldChannels(codes: string[], signal?: AbortSignal) {
  if (worldChannels) return Promise.resolve(worldChannels);
  if (!worldRequest) {
    worldRequest = Promise.all(codes.map((code) => fetchCatalogChannels(code)))
      .then((lists) => {
        worldChannels = lists.flat();
        return worldChannels;
      })
      .catch((error) => {
        worldRequest = null;
        throw error;
      });
  }
  if (!signal) return worldRequest;
  return worldRequest.then((channels) => {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    return channels;
  });
}

const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ["usa", "america"],
  GB: ["uk", "britain"],
  AE: ["uae"],
};

export function searchTokens(query: string) {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function textHasToken(text: string, token: string) {
  const value = text.toLowerCase();
  if (token.length > 3) return value.includes(token);
  return new RegExp(`(?:^|[^a-z0-9])${token}(?:$|[^a-z0-9])`).test(value);
}

function countryMatchesToken(country: CatalogCountry, token: string) {
  if (textHasToken(country.name, token)) return true;
  if (country.code.toLowerCase() === token) return true;
  return COUNTRY_ALIASES[country.code]?.includes(token) ?? false;
}

export function countryMatchesQuery(country: CatalogCountry, query: string) {
  const tokens = searchTokens(query);
  if (!tokens.length) return true;
  return tokens.every((token) => countryMatchesToken(country, token));
}

function channelMatchesToken(
  channel: Channel,
  token: string,
  country?: CatalogCountry,
) {
  if (textHasToken(channel.name, token)) return true;
  if (channel.quality && textHasToken(channel.quality, token)) return true;
  if (channel.categories?.some((category) => textHasToken(category, token)))
    return true;
  if (channel.labels?.some((label) => textHasToken(label, token))) return true;
  if (country && countryMatchesToken(country, token)) return true;
  return false;
}

export function channelMatchesQuery(
  channel: Channel,
  query: string,
  country?: CatalogCountry,
) {
  const tokens = searchTokens(query);
  if (!tokens.length) return true;
  return tokens.every((token) => channelMatchesToken(channel, token, country));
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
  if (
    navigator.sendBeacon?.(
      path,
      new Blob([payload], { type: "application/json" }),
    )
  ) {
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
