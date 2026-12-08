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

const WIDTH = 960;
const HEIGHT = 440;
// En dessous de cette surface (px²), un pays est signalé par un point.
const SMALL_AREA = 8;
// Pays sans code numérique ISO dans world-atlas : codes utilisés par Umami.
const EXTRA = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };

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

const projection = geoEqualEarth().fitExtent(
  [
    [2, 2],
    [WIDTH - 2, HEIGHT - 2],
  ],
  { type: "FeatureCollection", features: base },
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

const shapes = [...base, ...extras].map((f) => {
  const code = codeOf(f);
  if (!code) throw new Error(`Code inconnu : ${f.properties.name}`);
  const shape = { code, d: path(f), c: anchor(f) };
  if (path.area(f) < SMALL_AREA) shape.small = true;
  return shape;
});

const body = `// Généré par scripts/build-world-map.mjs (world-atlas 110m + petits pays du 50m,
// Equal Earth). Ne pas modifier.
export const WORLD_WIDTH = ${WIDTH};
export const WORLD_HEIGHT = ${HEIGHT};
// Code ISO alpha-2 (celui d'Umami), tracé SVG, point d'ancrage (centre du plus
// grand morceau) et \`small\` pour les pays trop petits pour être visés : ils
// sont signalés par un point. Un même code peut revenir (Chypre du Nord).
export const WORLD_COUNTRIES: {
  code: string;
  d: string;
  c: [number, number];
  small?: true;
}[] = ${JSON.stringify(shapes)};
`;
writeFileSync(new URL("../src/data/world-map.ts", import.meta.url), body);
console.log(
  `${shapes.length} pays (${extras.length} du 50m, ${shapes.filter((s) => s.small).length} petits), ${(body.length / 1024).toFixed(0)} ko`,
);
