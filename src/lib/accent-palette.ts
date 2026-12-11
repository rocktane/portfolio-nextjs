/**
 * Palettes d'accent : toute la palette verte du site, tournée vers une autre
 * teinte en OKLCH.
 *
 * Luminosité conservée, teinte et chroma libres : c'est ce qui garde le site
 * lisible quelle que soit la couleur choisie. Ensuite, chaque paire texte/fond
 * qui compte est vérifiée (WCAG) et corrigée si la nouvelle teinte la fait
 * passer sous le seuil. Les couleurs sémantiques (succès, alerte, danger,
 * avatar, ocre) ne bougent pas.
 *
 * Sert au script scripts/build-accents.ts (accents prédéfinis) et, dans le
 * navigateur, à la couleur personnalisée.
 */

export type Tokens = Record<string, string>;
export type Theme = "light" | "dark";
type Lch = [number, number, number];
type Color = { lch: Lch; alpha: number };
export type Palette = Record<string, Color>;

/** Teinte d'origine du site : --forest en clair. */
export const REFERENCE = "#245b46";
const FIXED = new Set([
  "--accent-warm",
  "--avatar-bg",
  "--avatar-ink",
  "--success",
  "--warning",
  "--danger",
]);
/** Au-delà, les surfaces deviennent criardes : la chroma est plafonnée. */
const MAX_CHROMA_FACTOR = 1.8;

/**
 * Paires vérifiées : [texte, fond, ratio minimal, jeton à corriger].
 * Le jeton corrigé s'éloigne de l'autre en luminosité jusqu'au seuil.
 */
export const PAIRS: [string, string, number, "fg" | "bg"][] = [
  ["--ink", "--paper", 7, "fg"],
  ["--ink-secondary", "--paper", 4.5, "fg"],
  ["--ink-secondary", "--card", 4.5, "fg"],
  ["--forest", "--paper", 4.5, "fg"],
  ["--link-strong", "--paper", 4.5, "fg"],
  ["--tag-ink", "--card", 4.5, "fg"],
  ["--subtle-ink", "--paper", 4.5, "fg"],
  ["--soft-ink", "--card", 4.5, "fg"],
  ["--muted-chip-ink", "--muted-chip", 4.5, "fg"],
  ["--selection-ink", "--selection", 4.5, "fg"],
  ["--on-action", "--action", 4.5, "bg"],
  ["--on-action", "--action-hover", 4.5, "bg"],
  ["--assistant-hdr-ink", "--assistant-hdr", 4.5, "bg"],
];
/** Paires affichées dans le rapport de lisibilité de la page Réglages. */
export const REPORTED: { fg: string; bg: string; label: string }[] = [
  { fg: "--on-action", bg: "--action", label: "Boutons" },
  { fg: "--link-strong", bg: "--paper", label: "Liens" },
  { fg: "--ink-secondary", bg: "--paper", label: "Texte secondaire" },
  {
    fg: "--assistant-hdr-ink",
    bg: "--assistant-hdr",
    label: "En-tête de l’assistant",
  },
];

/** Textes secondaires : rapprochés de l'encre en contraste renforcé. */
const CONTRAST_INK = [
  "--ink-secondary",
  "--subtle-ink",
  "--soft-ink",
  "--slash",
  "--tag-ink",
  "--brand-muted",
  "--muted-chip-ink",
];
/** Traits et bordures : un cran plus marqués. */
const CONTRAST_LINE = ["--line", "--border", "--border-strong"];

// --- Conversions sRGB <-> OKLCH ---------------------------------------------
export function parseColor(value: string): { rgb: number[]; alpha: number } {
  if (value.startsWith("#")) {
    let hex = value.slice(1);
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return { rgb: [n(0), n(2), n(4)], alpha: hex.length === 8 ? n(6) : 1 };
  }
  const [r, g, b, a] = value.match(/[\d.]+%?/g) ?? [];
  const alpha = a ? (a.endsWith("%") ? parseFloat(a) / 100 : +a) : 1;
  return { rgb: [r, g, b].map((v) => Number(v) / 255), alpha };
}
const toLinear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGamma = (c: number) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
export function toOklch(rgb: number[]): Lch {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
function fromOklch([L, C, H]: Lch): number[] {
  const A = C * Math.cos((H * Math.PI) / 180);
  const B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGamma);
}
const inGamut = (rgb: number[]) =>
  rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
/** Ramène la couleur dans sRGB en réduisant la chroma, teinte et luminosité gardées. */
function fit(lch: Lch): number[] {
  const [L, C, H] = lch;
  if (inGamut(fromOklch(lch))) return fromOklch(lch).map(clamp01);
  let low = 0;
  let high = C;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut(fromOklch([L, mid, H]))) low = mid;
    else high = mid;
  }
  return fromOklch([L, low, H]).map(clamp01);
}
const clamp01 = (c: number) => Math.min(1, Math.max(0, c));
export function toHex(rgb: number[], alpha = 1) {
  const hex = (c: number) =>
    Math.round(clamp01(c) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${rgb.map(hex).join("")}${alpha < 1 ? hex(alpha) : ""}`;
}
function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: number[], b: number[]) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// --- Palettes ----------------------------------------------------------------
const referenceLch = toOklch(parseColor(REFERENCE).rgb);

/** Teinte et intensité d'une couleur choisie, relatives au vert d'origine. */
export function accentFromColor(hex: string) {
  const [, C, H] = toOklch(parseColor(hex).rgb);
  return {
    hue: H,
    chroma: Math.min(MAX_CHROMA_FACTOR, C / referenceLch[1]),
  };
}

export type AccentShift = { hue: number; chroma: number };

function rotate(tokens: Tokens, shift?: AccentShift): Palette {
  const out: Palette = {};
  for (const [name, value] of Object.entries(tokens)) {
    if (FIXED.has(name)) continue;
    const { rgb, alpha } = parseColor(value);
    const [L, C, H] = toOklch(rgb);
    out[name] = shift
      ? { lch: [L, C * shift.chroma, H + shift.hue - referenceLch[2]], alpha }
      : { lch: [L, C, H], alpha };
  }
  return out;
}
/** Couleur telle qu'elle sera écrite : les contrastes se vérifient après arrondi. */
const rgbOf = (color: Color) => parseColor(toHex(fit(color.lch))).rgb;

/** Corrige les paires sous le seuil ; renvoie la liste des jetons ajustés. */
function ensureLegible(palette: Palette): string[] {
  const adjusted = new Set<string>();
  for (const [fg, bg, min, fix] of PAIRS) {
    if (!palette[fg] || !palette[bg]) continue;
    const moving = fix === "fg" ? fg : bg;
    const other = fix === "fg" ? bg : fg;
    const direction = palette[moving].lch[0] < palette[other].lch[0] ? -1 : 1;
    for (let step = 0; step < 80; step++) {
      if (contrastRatio(rgbOf(palette[fg]), rgbOf(palette[bg])) >= min) break;
      const [L, C, H] = palette[moving].lch;
      palette[moving] = {
        ...palette[moving],
        lch: [Math.min(1, Math.max(0, L + direction * 0.01)), C, H],
      };
      adjusted.add(moving);
    }
  }
  return [...adjusted];
}

function withContrast(palette: Palette): Palette {
  const out: Palette = {};
  const ink = palette["--ink"].lch[0];
  for (const [names, amount] of [
    [CONTRAST_INK, 0.5],
    [CONTRAST_LINE, 0.22],
  ] as const) {
    for (const name of names) {
      if (!palette[name]) continue;
      const { lch, alpha } = palette[name];
      out[name] = {
        lch: [lch[0] + (ink - lch[0]) * amount, lch[1], lch[2]],
        alpha,
      };
    }
  }
  return out;
}

function rule(selector: string, palette: Palette) {
  const lines = Object.entries(palette).map(
    ([name, color]) => `  ${name}: ${toHex(rgbOf(color), color.alpha)};`,
  );
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

export type BasePalette = Record<Theme, Tokens>;

export type AccentResult = {
  css: string;
  /** Jetons corrigés pour rester lisibles, par thème. */
  adjusted: Record<Theme, string[]>;
  /** Ratios des paires affichées, par thème. */
  report: Record<Theme, { label: string; ratio: number }[]>;
  /** Couleur des boutons effectivement retenue, par thème. */
  action: Record<Theme, string>;
};

/**
 * CSS d'un accent pour les deux thèmes, avec sa variante contrastée.
 * Sans `shift`, la palette d'origine : seul le contraste renforcé est émis.
 */
export function buildAccent(
  base: BasePalette,
  name: string,
  shift?: AccentShift,
): AccentResult {
  let css = "";
  const adjusted = {} as AccentResult["adjusted"];
  const report = {} as AccentResult["report"];
  const action = {} as AccentResult["action"];
  for (const theme of ["light", "dark"] as const) {
    const palette = rotate(base[theme], shift);
    adjusted[theme] = shift ? ensureLegible(palette) : [];
    report[theme] = REPORTED.map(({ fg, bg, label }) => ({
      label,
      ratio: contrastRatio(rgbOf(palette[fg]), rgbOf(palette[bg])),
    }));
    action[theme] = toHex(rgbOf(palette["--action"]));
    const selector = `:root[data-theme="${theme}"][data-accent="${name}"]`;
    if (shift) css += rule(selector, palette);
    // Le contraste renforcé rapproche les textes de l'encre : il ne peut
    // qu'améliorer les paires déjà vérifiées.
    css += rule(`${selector}[data-contrast="high"]`, withContrast(palette));
  }
  return { css, adjusted, report, action };
}

/**
 * Encre lisible sur un fond donné : une encre teintée de la même couleur si
 * elle atteint 4,5:1, sinon le noir ou le blanc (le meilleur des deux dépasse
 * toujours 4,58:1).
 */
export function readableInk(hex: string) {
  const { rgb } = parseColor(hex);
  const [, C, H] = toOklch(rgb);
  // Comparées après arrondi en hexadécimal : c'est la valeur affichée.
  const ratio = (ink: string) => contrastRatio(parseColor(ink).rgb, rgb);
  const [best] = [
    toHex(fit([0.28, Math.min(C, 0.06), H])),
    toHex(fit([0.97, Math.min(C, 0.02), H])),
  ].sort((a, b) => ratio(b) - ratio(a));
  if (ratio(best) >= 4.5) return best;
  return ratio("#000000") >= ratio("#ffffff") ? "#000000" : "#ffffff";
}
