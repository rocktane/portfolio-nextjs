// Génère src/data/world-map.ts : tracés SVG des pays (projection Equal Earth),
// calculés une fois ici pour que la page Statistiques n'embarque ni d3 ni
// les frontières brutes. Relancer après un changement de projection ou de
// résolution : bun scripts/build-world-map.mjs
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoEqualEarth, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries from "i18n-iso-countries";

const require = createRequire(import.meta.url);
const world = require("world-atlas/countries-110m.json");

const WIDTH = 960;
const HEIGHT = 440;
// Pays sans code numérique ISO dans world-atlas : codes utilisés par Umami.
const EXTRA = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };

const features = feature(world, world.objects.countries).features.filter(
  (f) => f.properties.name !== "Antarctica",
);
const projection = geoEqualEarth().fitExtent(
  [
    [2, 2],
    [WIDTH - 2, HEIGHT - 2],
  ],
  { type: "FeatureCollection", features },
);
const path = geoPath(projection).digits(1);

const shapes = features.map((f) => {
  const code = f.id
    ? countries.numericToAlpha2(f.id)
    : EXTRA[f.properties.name];
  if (!code) throw new Error(`Code inconnu : ${f.properties.name}`);
  return { code, d: path(f) };
});

const body = `// Généré par scripts/build-world-map.mjs (world-atlas 110m, Equal Earth). Ne pas modifier.
export const WORLD_WIDTH = ${WIDTH};
export const WORLD_HEIGHT = ${HEIGHT};
// Code ISO alpha-2 (celui d'Umami) et tracé SVG de chaque pays. Un même code
// peut revenir (territoire séparé, ex. Chypre du Nord).
export const WORLD_COUNTRIES: { code: string; d: string }[] = ${JSON.stringify(shapes)};
`;
writeFileSync(new URL("../src/data/world-map.ts", import.meta.url), body);
console.log(`${shapes.length} pays, ${(body.length / 1024).toFixed(0)} ko`);
