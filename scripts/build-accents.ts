// Génère, à partir des jetons de couleur des feuilles de style :
// - src/app/accents.css : les accents prédéfinis et le contraste renforcé ;
// - src/data/base-palette.ts : la palette d'origine, d'où le navigateur
//   calcule la couleur personnalisée.
//
// Relancer après toute modification des jetons :
//   bun scripts/build-accents.ts

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  buildAccent,
  type BasePalette,
  type Tokens,
} from "../src/lib/accent-palette";

const root = new URL("..", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Teinte OKLCH cible et facteur de chroma de chaque accent prédéfini. */
const ACCENTS = {
  ocean: { hue: 245, chroma: 1.05 },
  prune: { hue: 320, chroma: 1 },
  terracotta: { hue: 42, chroma: 1.1 },
  ardoise: { hue: 255, chroma: 0.18 },
};

function block(css: string, selector: string): Tokens {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Bloc introuvable : ${selector}`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const tokens: Tokens = {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g))
    if (/^(#[0-9a-f]{3,8}|rgb\()/i.test(value.trim()))
      tokens[name] = value.trim();
  return tokens;
}

const globals = read("src/app/globals.css");
const themes = read("src/app/themes.css");
const assistant = read("src/app/assistant.css");
const base: BasePalette = {
  light: {
    ...block(globals, ":root"),
    ...block(themes, ":root"),
    ...block(assistant, ":root"),
  },
  dark: {
    ...block(themes, ':root[data-theme="dark"]'),
    ...block(assistant, ':root[data-theme="dark"]'),
  },
};

let css =
  "/* Fichier généré par scripts/build-accents.ts : ne pas modifier à la main. */\n\n";
const swatches: Record<string, string> = {};
for (const [name, shift] of [
  ["foret", undefined],
  ...Object.entries(ACCENTS),
] as const) {
  const result = buildAccent(base, name, shift);
  css += result.css;
  swatches[name] = result.action.light;
  for (const theme of ["light", "dark"] as const)
    if (result.adjusted[theme].length)
      console.log(
        `${name} (${theme}) ajusté : ${result.adjusted[theme].join(", ")}`,
      );
}
writeFileSync(new URL("src/app/accents.css", root), css);

const json = JSON.stringify(base, null, 2);
const version = createHash("sha256").update(json).digest("hex").slice(0, 8);
writeFileSync(
  new URL("src/data/base-palette.ts", root),
  `// Fichier généré par scripts/build-accents.ts : ne pas modifier à la main.
import type { BasePalette } from "@/lib/accent-palette";

export const BASE_PALETTE: BasePalette = ${json};

/** Change avec la palette : invalide les couleurs personnalisées en cache. */
export const BASE_PALETTE_VERSION = "${version}";

/** Couleur des boutons de chaque accent prédéfini, en thème clair. */
export const ACCENT_SWATCHES = ${JSON.stringify(swatches, null, 2)} as const;
`,
);
console.log("src/app/accents.css et src/data/base-palette.ts écrits");
