/**
 * Réglages du visiteur (page /reglages), enregistrés dans ce navigateur.
 *
 * Les réglages visuels sont posés sur <html> (attributs `data-*`, variables
 * CSS, feuille de l'accent libre). SETTINGS_INIT rejoue ce rendu dans <head>,
 * avant le premier affichage, pour qu'aucun réglage ne clignote au chargement.
 */
import { ACCENT_SWATCHES, BASE_PALETTE_VERSION } from "@/data/base-palette";

export const SETTINGS_KEY = "atelier.settings.v1";

export const accents = [
  { value: "foret", label: "Forêt", swatch: ACCENT_SWATCHES.foret },
  { value: "ocean", label: "Océan", swatch: ACCENT_SWATCHES.ocean },
  { value: "prune", label: "Prune", swatch: ACCENT_SWATCHES.prune },
  {
    value: "terracotta",
    label: "Terracotta",
    swatch: ACCENT_SWATCHES.terracotta,
  },
  { value: "ardoise", label: "Ardoise", swatch: ACCENT_SWATCHES.ardoise },
  { value: "custom", label: "Libre", swatch: "" },
] as const;
/** Préréglages d'arrondi, en multiple du rayon d'origine (10 px). */
export const radii = [
  { value: 0, label: "Carré" },
  { value: 0.5, label: "Doux" },
  { value: 1, label: "Normal" },
  { value: 1.6, label: "Arrondi" },
] as const;
export const BASE_RADIUS_PX = 10;
export const MAX_RADIUS_SCALE = 2.4;
export const sidebarStyles = [
  { value: "flottante", label: "Flottante" },
  { value: "ancree", label: "Ancrée" },
] as const;
export const assistantLayouts = [
  { value: "bulle", label: "Bulle" },
  { value: "panneau", label: "Panneau latéral" },
] as const;
export const homeIconStyles = [
  { value: "flottantes", label: "Flottantes" },
  { value: "stickers", label: "Stickers" },
] as const;
export const avatarColors = [
  { value: "abricot", label: "Abricot", swatch: "#f3c08c" },
  { value: "menthe", label: "Menthe", swatch: "#a9dcbd" },
  { value: "ciel", label: "Ciel", swatch: "#a9cdef" },
  { value: "lilas", label: "Lilas", swatch: "#cdb8ec" },
  { value: "rose", label: "Rose", swatch: "#f2b3c4" },
  { value: "sable", label: "Sable", swatch: "#e2d3b0" },
  { value: "custom", label: "Libre", swatch: "" },
] as const;
export const temperatureUnits = [
  { value: "celsius", label: "Celsius (°C)" },
  { value: "fahrenheit", label: "Fahrenheit (°F)" },
] as const;

type Values<T extends readonly { value: string }[]> = T[number]["value"];
export type Settings = {
  accent: Values<typeof accents>;
  /** Couleur libre, quand `accent` vaut "custom". */
  customAccent: string;
  /** Multiple du rayon d'origine, de 0 (carré) à MAX_RADIUS_SCALE. */
  radiusScale: number;
  sidebarStyle: Values<typeof sidebarStyles>;
  assistantLayout: Values<typeof assistantLayouts>;
  assistantHidden: boolean;
  /** Logos des outils sur l'accueil : flottants, ou stickers à décoller. */
  homeIcons: Values<typeof homeIconStyles>;
  reduceMotion: boolean;
  highContrast: boolean;
  underlineLinks: boolean;
  radialThemeTransition: boolean;
  avatar: Values<typeof avatarColors>;
  customAvatar: string;
  temperatureUnit: Values<typeof temperatureUnits>;
};

export const defaultSettings: Settings = {
  accent: "foret",
  customAccent: "#2f6fb0",
  radiusScale: 1,
  sidebarStyle: "flottante",
  assistantLayout: "bulle",
  assistantHidden: false,
  homeIcons: "flottantes",
  reduceMotion: false,
  highContrast: false,
  underlineLinks: false,
  radialThemeTransition: true,
  avatar: "abricot",
  customAvatar: "#9fd3c7",
  temperatureUnit: "celsius",
};

const oneOf =
  (values: readonly unknown[]) =>
  (value: unknown): boolean =>
    values.includes(value);
const isBoolean = (value: unknown) => typeof value === "boolean";
const isHex = (value: unknown) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

const validators: { [K in keyof Settings]: (value: unknown) => boolean } = {
  accent: oneOf(accents.map((a) => a.value)),
  customAccent: isHex,
  radiusScale: (value) =>
    typeof value === "number" && value >= 0 && value <= MAX_RADIUS_SCALE,
  sidebarStyle: oneOf(sidebarStyles.map((s) => s.value)),
  assistantLayout: oneOf(assistantLayouts.map((l) => l.value)),
  assistantHidden: isBoolean,
  homeIcons: oneOf(homeIconStyles.map((h) => h.value)),
  reduceMotion: isBoolean,
  highContrast: isBoolean,
  underlineLinks: isBoolean,
  radialThemeTransition: isBoolean,
  avatar: oneOf(avatarColors.map((a) => a.value)),
  customAvatar: isHex,
  temperatureUnit: oneOf(temperatureUnits.map((u) => u.value)),
};

/** Ancien réglage d'arrondi par préréglage nommé. */
const legacyRadius: Record<string, number> = {
  carre: 0,
  doux: 0.5,
  normal: 1,
  arrondi: 1.6,
};

/** Garde chaque réglage valide, remplace les autres par leur valeur par défaut. */
export function sanitizeSettings(
  value: Partial<Settings> & { radius?: unknown },
): Settings {
  const out = { ...defaultSettings };
  for (const key of Object.keys(defaultSettings) as (keyof Settings)[]) {
    if (validators[key](value[key]))
      (out as Record<string, unknown>)[key] = value[key];
  }
  if (value.radiusScale === undefined && typeof value.radius === "string")
    out.radiusScale = legacyRadius[value.radius] ?? 1;
  return out;
}

/**
 * Rendu des réglages sur <html> : attributs, variables CSS et feuille de
 * l'accent libre. Il est mis en cache tel quel : le script de <head> n'a qu'à
 * le rejouer, sans refaire les calculs de couleur.
 */
export type AppliedSettings = {
  version: string;
  attrs: Record<string, string | null>;
  vars: Record<string, string | null>;
  css: string;
  /** Réglages dont ce rendu est issu, pour ne pas le recalculer au chargement. */
  source?: string;
};
export const APPLIED_KEY = "atelier.settings.applied";
export const ACCENT_STYLE_ID = "settings-accent";

/** Le même rejeu que SETTINGS_INIT, côté application. */
export function replayApplied(applied: AppliedSettings) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(applied.attrs)) {
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }
  for (const [name, value] of Object.entries(applied.vars)) {
    if (value === null) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  }
  let style = document.getElementById(ACCENT_STYLE_ID);
  if (!style && !applied.css) return;
  if (!style) {
    style = document.createElement("style");
    style.id = ACCENT_STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== applied.css) style.textContent = applied.css;
}

/** Réglage des animations, ou préférence système. */
export function prefersReducedMotion() {
  return (
    document.documentElement.dataset.motion === "reduce" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// Runs in <head>: replays the cached rendering before the first paint. A cache
// from another palette version is ignored; the app recomputes it on load.
export const SETTINGS_INIT = `(function(){try{var a=JSON.parse(localStorage.getItem('${APPLIED_KEY}'));if(!a||a.version!=='${BASE_PALETTE_VERSION}')return;var r=document.documentElement,n;for(n in a.attrs)if(a.attrs[n]!==null)r.setAttribute(n,a.attrs[n]);for(n in a.vars)if(a.vars[n]!==null)r.style.setProperty(n,a.vars[n]);if(a.css){var s=document.createElement('style');s.id='${ACCENT_STYLE_ID}';s.textContent=a.css;document.head.appendChild(s);}}catch(e){}})();`;

/** Toutes les clés locales du portfolio. */
export function clearLocalData() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("atelier.")) localStorage.removeItem(key);
  } catch {
    /* Storage denied: nothing was stored. */
  }
}
