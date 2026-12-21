import { useEffect, useId, useState } from "react";
import { geoArea, geoCircle, geoPath, geoProjection } from "d3-geo";
import { feature, merge, neighbors } from "topojson-client";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type {
  GeometryCollection,
  MultiPolygon as TopoMultiPolygon,
  Polygon as TopoPolygon,
  Topology,
} from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import {
  countryFlag,
  countryName,
  countryNumeric,
  countryTimeZone,
} from "~/lib/channels";
import { useTv } from "~/lib/tv-context";
import styles from "./WorldClock.module.scss";

const WIDTH = 720;
// Crop to 84°N–56°S, the way wall maps drop Antarctica.
const NORTH = 84;
const SOUTH = -56;
// Paper margin around the neat line, holding the degree border.
const MARGIN = 9;
const BORDER = 3.5;
const TICK_MS = 15_000;

// Miller cylindrical: the rectangular projection of the classroom wall map.
function miller(lambda: number, phi: number): [number, number] {
  return [lambda, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * phi))];
}
miller.invert = (x: number, y: number): [number, number] => [
  x,
  2.5 * Math.atan(Math.exp(0.8 * y)) - 0.625 * Math.PI,
];

const projection = geoProjection(miller)
  .scale(WIDTH / (2 * Math.PI))
  .translate([WIDTH / 2, 0]);
const path = geoPath(projection);

const latY = (lat: number) => projection([0, lat])?.[1] ?? 0;
const lonX = (lon: number) => ((lon + 180) / 360) * WIDTH;
const TOP = latY(NORTH);
const HEIGHT = latY(SOUTH) - TOP;
const VIEW_BOX = `${-MARGIN} ${TOP - MARGIN} ${WIDTH + MARGIN * 2} ${HEIGHT + MARGIN * 2}`;

// Borders as printed around 2003, before these splits were recognised.
const ERA: Record<string, string> = {
  "S. Sudan": "Sudan",
  Somaliland: "Somalia",
  Kosovo: "Serbia",
  Montenegro: "Serbia",
};
const LABELS: Record<string, string> = {
  "United States of America": "United States",
  "Dem. Rep. Congo": "Dem. Rep. of the Congo",
  Serbia: "Serbia & Montenegro",
};

// A political map's five tints: no two neighbours share one.
const TINTS = 5;

type Shape = TopoPolygon<{ name: string }> | TopoMultiPolygon<{ name: string }>;
type Country = Feature<Polygon | MultiPolygon, { name: string }>;

const topology = world as unknown as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;
const shapes = topology.objects.countries.geometries as Shape[];
const nameOf = (shape: Shape) =>
  ERA[shape.properties?.name ?? ""] ?? shape.properties?.name ?? "";

const groups = new Map<string, number[]>();
shapes.forEach((shape, i) => {
  if (!shape.properties || nameOf(shape) === "Antarctica") return;
  groups.set(nameOf(shape), [...(groups.get(nameOf(shape)) ?? []), i]);
});
const groupOf = new Map<number, number>();
[...groups.values()].forEach((members, g) =>
  members.forEach((i) => groupOf.set(i, g)),
);
const touching = neighbors(shapes);
const adjacent = [...groups.values()].map(
  (members) =>
    new Set(
      members
        .flatMap((i) => touching[i])
        .map((n) => groupOf.get(n))
        .filter((g): g is number => g !== undefined),
    ),
);

function colour(adjacency: Set<number>[]) {
  const tints: number[] = [];
  const used = Array<number>(TINTS).fill(0);
  const order = adjacency
    .map((_, g) => g)
    .sort((a, b) => adjacency[b].size - adjacency[a].size);
  for (const g of order) {
    const taken = new Set([...adjacency[g]].map((n) => tints[n]));
    const free = used
      .map((count, tint) => ({ count, tint }))
      .filter(({ tint }) => !taken.has(tint))
      .sort((a, b) => a.count - b.count);
    tints[g] = free[0]?.tint ?? 0;
    used[tints[g]]++;
  }
  return tints;
}
const tints = colour(adjacent);

const countries = [...groups.entries()].map(([name, members], g) => {
  const shape: Country =
    members.length === 1
      ? (feature(topology, shapes[members[0]]) as Country)
      : {
          type: "Feature",
          properties: { name },
          geometry: merge(topology, members.map((i) => shapes[i])),
        };
  const main = mainland(shape);
  const [[x0], [x1]] = path.bounds(main);
  const label = (LABELS[name] ?? name).toUpperCase();
  return {
    ids: members.map((i) => String(shapes[i].id)),
    name,
    d: path(shape) ?? "",
    tint: tints[g],
    pin: path.centroid(main),
    // Only name countries big enough to hold their name, as print would.
    label: label.length * 4.6 < (x1 - x0) * 0.9 ? label : undefined,
  };
});

const coast = path(merge(topology, shapes)) ?? "";

const meridians = Array.from({ length: 23 }, (_, i) => lonX(-165 + i * 15));
const parallels = [75, 60, 45, 30, 15, -15, -30, -45].map(latY);
const circles = [66.56, 23.44, 0, -23.44].map(latY);

// The alternating "railroad" border, one block per 15°.
const lonBlocks = Array.from({ length: 24 }, (_, i) => [lonX(-180 + i * 15), WIDTH / 24]);
const latStops = [NORTH, 75, 60, 45, 30, 15, 0, -15, -30, -45, SOUTH].map(latY);
const latBlocks = latStops.slice(1).map((y, i) => [latStops[i], y - latStops[i]]);

const OCEANS: { at: [number, number]; lines: string[] }[] = [
  { at: [-142, 18], lines: ["NORTH", "PACIFIC", "OCEAN"] },
  { at: [-118, -14], lines: ["SOUTH", "PACIFIC", "OCEAN"] },
  { at: [168, 22], lines: ["PACIFIC", "OCEAN"] },
  { at: [-40, 30], lines: ["NORTH", "ATLANTIC", "OCEAN"] },
  { at: [-18, -24], lines: ["SOUTH", "ATLANTIC", "OCEAN"] },
  { at: [80, -22], lines: ["INDIAN", "OCEAN"] },
  { at: [0, 79], lines: ["ARCTIC OCEAN"] },
];
const CARTOUCHE = projection([-132, -42]) ?? [0, 0];
const SUN_RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return `M${4.4 * Math.cos(a)} ${4.4 * Math.sin(a)}L${6.6 * Math.cos(a)} ${6.6 * Math.sin(a)}`;
}).join("");

// The largest polygon, so overseas territories don't drag the pin to sea.
function mainland(country: Country): Country {
  if (country.geometry.type !== "MultiPolygon") return country;
  const polygons = country.geometry.coordinates.map(
    (coordinates): Country => ({
      ...country,
      geometry: { type: "Polygon", coordinates },
    }),
  );
  return polygons.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
}

// Where the sun is overhead, from NOAA's low-precision solar equations.
function subsolarPoint(date: Date): [number, number] {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const hours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const day = Math.floor((date.getTime() - start) / 86_400_000);
  const g = ((2 * Math.PI) / 365) * (day + (hours - 12) / 24);
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const longitude = -15 * (hours - 12 + equationOfTime / 60);
  return [((longitude + 540) % 360) - 180, (declination * 180) / Math.PI];
}

function nightPath(sun: [number, number], radius: number) {
  const antipode: [number, number] = [sun[0] + 180, -sun[1]];
  return path(geoCircle().center(antipode).radius(radius).precision(2)()) ?? "";
}

function formatTime(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

function placeName(timeZone: string) {
  return timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
}

export default function WorldClock() {
  const { channel, focusCountry } = useTv();
  const [now, setNow] = useState(() => new Date());
  const id = useId();

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(interval);
  }, []);

  const sun = subsolarPoint(now);
  const [sunX, sunY] = projection(sun) ?? [0, 0];
  // Follows the remote: the country being scrolled past, else the one selected.
  const focus = focusCountry || undefined;
  const numeric = countryNumeric(focus);
  const highlighted = countries.find((c) => numeric && c.ids.includes(numeric));
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const focusZone = countryTimeZone(focus);
  const country = countryName(focus);
  const onAir = !!focus && channel?.country === focus;

  return (
    <figure className={styles.clock}>
      <div className={styles.sheet}>
        <svg
          className={styles.map}
          viewBox={VIEW_BOX}
          style={{ aspectRatio: `${WIDTH + MARGIN * 2} / ${HEIGHT + MARGIN * 2}` }}
          role="img"
          aria-label={`World map showing day and night, with ${country} highlighted`}
        >
          <defs>
            <clipPath id={`${id}-face`}>
              <rect y={TOP} width={WIDTH} height={HEIGHT} />
            </clipPath>
            <radialGradient id={`${id}-pin`} cx="35%" cy="30%" r="75%">
              <stop offset="0" stopColor="#fff3b8" />
              <stop offset="0.45" stopColor="#f5c21b" />
              <stop offset="1" stopColor="#8a5a00" />
            </radialGradient>
          </defs>

          <rect
            className={styles.paper}
            x={-MARGIN}
            y={TOP - MARGIN}
            width={WIDTH + MARGIN * 2}
            height={HEIGHT + MARGIN * 2}
          />

          <g clipPath={`url(#${id}-face)`}>
            <rect className={styles.sea} y={TOP} width={WIDTH} height={HEIGHT} />
            <path
              className={styles.graticule}
              d={[
                ...meridians.map((x) => `M${x} ${TOP}V${TOP + HEIGHT}`),
                ...parallels.map((y) => `M0 ${y}H${WIDTH}`),
              ].join("")}
            />
            <path className={styles.shelf} d={coast} />
            <path className={styles.shallows} d={coast} />
            {countries.map((c) => (
              <path
                key={c.name}
                d={c.d}
                className={c === highlighted ? styles.onAir : styles.land}
                data-tint={c.tint}
              />
            ))}
            <path className={styles.coast} d={coast} />
            <path
              className={styles.circles}
              d={circles.map((y) => `M0 ${y}H${WIDTH}`).join("")}
            />

            <g className={styles.oceans}>
              {OCEANS.map(({ at, lines }) => {
                const [x, y] = projection(at) ?? [0, 0];
                return (
                  <text key={lines.join(" ") + at} x={x} y={y - (lines.length - 1) * 4.5}>
                    {lines.map((line, i) => (
                      <tspan key={line} x={x} dy={i ? 9 : 0}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                );
              })}
            </g>
            <g className={styles.names}>
              {countries.map(
                (c) =>
                  c.label && (
                    <text
                      key={c.name}
                      x={c.pin[0]}
                      // Drop below the pushpin rather than under it.
                      y={c.pin[1] + (c === highlighted ? 10 : 2)}
                      className={c === highlighted ? styles.onAirName : undefined}
                    >
                      {c.label}
                    </text>
                  ),
              )}
            </g>

            <path className={styles.twilight} d={nightPath(sun, 90)} />
            <path className={styles.night} d={nightPath(sun, 84)} />
            <g className={styles.sun} transform={`translate(${sunX} ${sunY})`}>
              <path d={SUN_RAYS} />
              <circle r={3} />
            </g>
          </g>

          <g
            className={styles.cartouche}
            transform={`translate(${CARTOUCHE[0]} ${CARTOUCHE[1]})`}
          >
            <rect x={-46} y={-15} width={92} height={30} />
            <rect className={styles.cartoucheInner} x={-44} y={-13} width={88} height={26} />
            <text className={styles.title} y={1}>
              THE WORLD
            </text>
            <text className={styles.subtitle} y={9}>
              POLITICAL MAP · DAY &amp; NIGHT
            </text>
          </g>

          <g className={styles.border}>
            {lonBlocks.map(([x, w], i) =>
              i % 2 ? null : (
                <g key={x}>
                  <rect x={x} y={TOP - BORDER} width={w} height={BORDER} />
                  <rect x={x} y={TOP + HEIGHT} width={w} height={BORDER} />
                </g>
              ),
            )}
            {latBlocks.map(([y, h], i) =>
              i % 2 ? null : (
                <g key={y}>
                  <rect x={-BORDER} y={y} width={BORDER} height={h} />
                  <rect x={WIDTH} y={y} width={BORDER} height={h} />
                </g>
              ),
            )}
          </g>
          <rect
            className={styles.neatLine}
            x={-BORDER}
            y={TOP - BORDER}
            width={WIDTH + BORDER * 2}
            height={HEIGHT + BORDER * 2}
          />
          <rect className={styles.neatLine} y={TOP} width={WIDTH} height={HEIGHT} />

          {highlighted && (
            <g transform={`translate(${highlighted.pin[0]} ${highlighted.pin[1]})`}>
              <g key={highlighted.name} className={styles.pushpin}>
                <ellipse className={styles.pinShadow} cx={2.2} cy={2.6} rx={3.6} ry={2.8} />
                <circle r={3.6} fill={`url(#${id}-pin)`} />
                <circle className={styles.pinGlint} cx={-1.2} cy={-1.3} r={1} />
              </g>
            </g>
          )}
        </svg>
      </div>
      <figcaption className={styles.caption}>
        <span className={styles.reading}>
          <span className={styles.label}>{placeName(localZone)}</span>
          <time dateTime={now.toISOString()}>{formatTime(now)}</time>
        </span>
        <span className={`${styles.reading} ${styles.readingEnd}`}>
          <span className={styles.label}>
            {onAir ? "On air" : "Browsing"} · {countryFlag(focus)} {country}
          </span>
          {focusZone && <time>{formatTime(now, focusZone)}</time>}
        </span>
      </figcaption>
    </figure>
  );
}
