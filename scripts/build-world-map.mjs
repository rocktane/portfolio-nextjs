// Génère src/data/world-map.ts : tracés SVG des pays (projection Equal Earth),
// calculés une fois ici pour que la page Statistiques n'embarque ni d3 ni
// les frontières brutes. Relancer après un changement de projection ou de
// résolution : bun scripts/build-world-map.mjs
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoArea, geoCentroid, geoEqualEarth, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries from "i18n-iso-countries";

const require = createRequire(import.meta.url);
const coarse = require("world-atlas/countries-110m.json");
const fine = require("world-atlas/countries-50m.json");
const finest = require("world-atlas/countries-10m.json");

const WIDTH = 960;
const HEIGHT = 440;
// En dessous de cette surface (px²), un pays est signalé par un point.
const SMALL_AREA = 8;
// Pays sans code numérique ISO dans world-atlas : codes utilisés par Umami.
const EXTRA = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };
// Territoires sans contour propre dans world-atlas (inclus dans un autre pays
// ou absents) : un simple point à ces coordonnées [longitude, latitude].
const POINTS = {
  GF: [-53.1, 3.9], // Guyane (dans le contour de la France)
  GP: [-61.55, 16.25],
  MQ: [-61.0, 14.64],
  YT: [45.15, -12.8],
  RE: [55.53, -21.12],
  SJ: [16.0, 78.5], // Svalbard (dans le contour de la Norvège)
  CX: [105.69, -10.45],
  CC: [96.87, -12.17],
  BV: [3.4, -54.42],
  TK: [-171.85, -9.2],
  BQ: [-68.27, 12.18],
};

const features = (topo) =>
  feature(topo, topo.objects.countries).features.filter(
    (f) => f.properties.name !== "Antarctica",
  );
const codeOf = (f) =>
  f.id ? countries.numericToAlpha2(f.id) : EXTRA[f.properties.name];

// Contours simplifiés (110m), complétés par les petits pays et territoires
// qui n'y figurent pas (Singapour, Hong Kong, Malte…), pris dans le 50m.
const base = features(coarse);
const known = new Set(base.map((f) => f.id));
const extras = features(fine).filter((f) => f.id && !known.has(f.id));
for (const f of extras) known.add(f.id);
// Les rares absents du 50m (Gibraltar, Tuvalu…) viennent du 10m.
const tiny = features(finest).filter((f) => f.id && !known.has(f.id));

// Marge : les points des petits pays restent entiers dans le cadre.
const MARGIN = 6;
// Rayon des points (identique à celui du composant) et écart minimal entre deux.
const DOT_RADIUS = 3.5;
const DOT_GAP = 2 * DOT_RADIUS + 1;
const projection = geoEqualEarth().fitExtent(
  [
    [MARGIN, MARGIN],
    [WIDTH - MARGIN, HEIGHT - MARGIN],
  ],
  { type: "FeatureCollection", features: [...base, ...extras, ...tiny] },
);
const path = geoPath(projection).digits(1);

// Centre du plus grand morceau du pays (la France sans la Guyane, par exemple).
function anchor(f) {
  const parts =
    f.geometry.type === "MultiPolygon"
      ? f.geometry.coordinates.map((coordinates) => ({
          type: "Polygon",
          coordinates,
        }))
      : [f.geometry];
  const main = parts.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
  return projection(geoCentroid(main)).map((v) => Math.round(v * 10) / 10);
}

const shapes = [...base, ...extras, ...tiny].map((f) => {
  const code = codeOf(f);
  if (!code) throw new Error(`Code inconnu : ${f.properties.name}`);
  const shape = { code, d: path(f), c: anchor(f) };
  if (path.area(f) < SMALL_AREA) shape.small = true;
  return shape;
});
for (const [code, lonLat] of Object.entries(POINTS)) {
  if (shapes.some((s) => s.code === code))
    throw new Error(`${code} a déjà un contour`);
  const c = projection(lonLat).map((v) => Math.round(v * 10) / 10);
  shapes.push({ code, d: "", c, small: true });
}
const missing = Object.keys(countries.getAlpha2Codes()).filter(
  (code) => code !== "AQ" && !shapes.some((s) => s.code === code),
);
if (missing.length) throw new Error(`Codes sans repère : ${missing}`);

// Écarte les points voisins (Antilles, Bonaire et Curaçao…) pour que chacun
// garde sa propre zone à viser, et les garde dans le cadre.
const dots = shapes.filter((s) => s.small);
const clamp = (v, max) => Math.min(max - MARGIN, Math.max(MARGIN, v));
for (let round = 0; round < 200; round++) {
  let moved = false;
  for (let i = 0; i < dots.length; i++)
    for (let j = i + 1; j < dots.length; j++) {
      const [a, b] = [dots[i].c, dots[j].c];
      let dx = b[0] - a[0];
      let dy = b[1] - a[1];
      const dist = Math.hypot(dx, dy);
      if (dist >= DOT_GAP) continue;
      if (dist === 0) [dx, dy] = [1, 0];
      const push = (DOT_GAP - dist) / 2 / (dist || 1);
      a[0] -= dx * push;
      a[1] -= dy * push;
      b[0] += dx * push;
      b[1] += dy * push;
      moved = true;
    }
  for (const d of dots) d.c = [clamp(d.c[0], WIDTH), clamp(d.c[1], HEIGHT)];
  if (!moved) break;
}
for (const s of shapes)
  s.c = [
    clamp(Math.round(s.c[0] * 10) / 10, WIDTH),
    clamp(Math.round(s.c[1] * 10) / 10, HEIGHT),
  ];
for (let i = 0; i < dots.length; i++)
  for (let j = i + 1; j < dots.length; j++)
    if (
      Math.hypot(dots[i].c[0] - dots[j].c[0], dots[i].c[1] - dots[j].c[1]) <
      DOT_GAP - 0.3
    )
      throw new Error(`Points trop proches : ${dots[i].code} ${dots[j].code}`);

const body = `// Généré par scripts/build-world-map.mjs (world-atlas 110m, petits pays du 50m
// et du 10m, points pour les territoires sans contour ; Equal Earth).
// Ne pas modifier.
export const WORLD_WIDTH = ${WIDTH};
export const WORLD_HEIGHT = ${HEIGHT};
// Code ISO alpha-2 (celui d'Umami), tracé SVG, point d'ancrage (centre du plus
// grand morceau) et \`small\` pour les pays trop petits pour être visés : ils
// sont signalés par un point (tracé vide : point seul). Un même code peut
// revenir (Chypre du Nord).
export const WORLD_COUNTRIES: {
  code: string;
  d: string;
  c: [number, number];
  small?: true;
}[] = ${JSON.stringify(shapes)};
`;
writeFileSync(new URL("../src/data/world-map.ts", import.meta.url), body);
console.log(
  `${shapes.length} pays (${extras.length} du 50m, ${tiny.length} du 10m, ${shapes.filter((s) => s.small).length} petits), ${(body.length / 1024).toFixed(0)} ko`,
);
