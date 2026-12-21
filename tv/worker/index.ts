export { CountryRatings } from "./ratings";

const RATINGS_TTL_S = 300;
const COUNTRY = /^[A-Z]{2}$/;
const MAX_ID = 200;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const json = (body: unknown, init?: ResponseInit) =>
  Response.json(body, {
    ...init,
    headers: { "Cache-Control": "no-store", ...SECURITY_HEADERS, ...init?.headers },
  });

const error = (status: number, code: string, message: string) =>
  json({ error: { code, message } }, { status });

const noContent = () => new Response(null, { status: 204, headers: SECURITY_HEADERS });

/** IPv4 as-is; IPv6 cut to its /64, since one connection can rotate through a whole /64. */
function network(ip: string) {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = ip.includes("::")
    ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right]
    : left;
  return groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":");
}

const encoder = new TextEncoder();
let hmacKey: Promise<CryptoKey> | undefined;

/**
 * A keyed, daily-rotating hash of the viewer's network, so viewers can be
 * counted once without storing IPs, and the hashes can't be reversed by
 * brute-forcing the IPv4 space without the secret.
 */
async function viewerKey(request: Request, secret: string) {
  hmacKey ??= crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const ip = network(request.headers.get("CF-Connecting-IP") ?? "unknown");
  const day = new Date().toISOString().slice(0, 10);
  const mac = await crypto.subtle.sign("HMAC", await hmacKey, encoder.encode(`${ip}:${day}`));
  return [...new Uint8Array(mac).slice(0, 12)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Channel ids per country, read from the deployed catalog once per isolate.
// A deploy (including the daily catalog refresh) starts fresh isolates.
const catalogs = new Map<string, Promise<Set<string>>>();

function catalogIds(env: Env, origin: string, country: string) {
  let ids = catalogs.get(country);
  if (!ids) {
    ids = env.ASSETS.fetch(new Request(`${origin}/channels/${country}.json`))
      .then(async (response) => {
        if (!response.ok) return new Set<string>();
        const file = (await response.json()) as { channels: { id: string }[] };
        return new Set(file.channels.map((channel) => channel.id));
      })
      .catch(() => {
        catalogs.delete(country);
        return new Set<string>();
      });
    catalogs.set(country, ids);
  }
  return ids;
}

async function readReport(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    country?: unknown;
    ok?: unknown;
  } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const country = typeof body?.country === "string" ? body.country : "";
  if (!id || id.length > MAX_ID || !COUNTRY.test(country)) return null;
  return { id, country, ok: body?.ok === true };
}

async function api(request: Request, env: Env, ctx: ExecutionContext, url: URL) {
  const route = `${request.method} ${url.pathname}`;
  const limitKey = network(request.headers.get("CF-Connecting-IP") ?? "unknown");

  if (route === "GET /api/geo") {
    return json({ country: request.cf?.country ?? null });
  }

  if (route === "GET /api/ratings") {
    const country = url.searchParams.get("country") ?? "";
    if (!COUNTRY.test(country)) return error(400, "bad_request", "country must be a 2-letter code");
    const cache = caches.default;
    const cacheKey = new Request(`${url.origin}/api/ratings?country=${country}`);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    if (!(await env.READ_LIMITER.limit({ key: limitKey })).success) {
      return error(429, "rate_limited", "Too many requests");
    }
    const ratings = await env.RATINGS.getByName(country).ratings();
    const response = Response.json(ratings, {
      headers: { "Cache-Control": `public, max-age=${RATINGS_TTL_S}`, ...SECURITY_HEADERS },
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  if (route === "POST /api/watch" || route === "POST /api/health") {
    if (!(await env.REPORT_LIMITER.limit({ key: limitKey })).success) {
      return error(429, "rate_limited", "Too many requests");
    }
    const report = await readReport(request);
    if (!report) return error(400, "bad_request", "Expected { id, country }");
    if (!(await catalogIds(env, url.origin, report.country)).has(report.id)) {
      return error(404, "not_found", "No such channel");
    }
    if (!env.VIEWER_SECRET) {
      console.error("VIEWER_SECRET is not set; dropping report");
      return noContent();
    }
    const stub = env.RATINGS.getByName(report.country);
    const viewer = await viewerKey(request, env.VIEWER_SECRET);
    if (route === "POST /api/watch") await stub.watch(report.id, viewer);
    else await stub.health(report.id, viewer, report.ok);
    return noContent();
  }

  return error(404, "not_found", "No such endpoint");
}

const SQUARE_OG_IMAGE = "https://tv.studioblr.com/og-square.png";

// Discord shows square previews well; other sites crop them, so only its
// crawler gets the square image instead of the 1200×630 one.
function discordPreview(response: Response) {
  const set = (name: string, value: string) => ({
    element: (el: Element) => void el.setAttribute(name, value),
  });
  return new HTMLRewriter()
    .on('meta[property="og:image"], meta[name="twitter:image"]', set("content", SQUARE_OG_IMAGE))
    .on('meta[property="og:image:height"]', set("content", "1200"))
    .transform(response);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return api(request, env, ctx, url);
    const response = await env.ASSETS.fetch(request);
    if (url.pathname === "/" && /Discordbot/i.test(request.headers.get("User-Agent") ?? "")) {
      return discordPreview(response);
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
