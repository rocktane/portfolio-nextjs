import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local-store";
import {
  applyTheme,
  readThemePreference,
  saveThemePreference,
  setThemeResolver,
  type ThemePreference,
} from "./theme";
import {
  accentFromColor,
  buildAccent,
  readableInk,
  type AccentResult,
} from "./accent-palette";
import { BASE_PALETTE, BASE_PALETTE_VERSION } from "@/data/base-palette";
import {
  APPLIED_KEY,
  defaultSettings,
  replayApplied,
  sanitizeSettings,
  SETTINGS_KEY,
  type AppliedSettings,
  type Settings,
} from "./settings-schema";

// Le schéma est séparé pour que layout.tsx (composant serveur) importe
// SETTINGS_INIT sans tirer le store ni le calcul des couleurs.
export * from "./settings-schema";

const isSettingsRecord = (value: unknown): value is Settings =>
  !!value && typeof value === "object" && !Array.isArray(value);

export const settingsStore = createLocalStore<Settings>(
  SETTINGS_KEY,
  defaultSettings,
  isSettingsRecord,
  sanitizeSettings,
);

/*
 * Brouillon de la page Réglages : chaque modification s'applique tout de suite
 * au site (attributs, accent, thème, assistant, météo…) mais n'est écrite dans
 * le localStorage qu'à l'enregistrement. Sans brouillon, le site suit les
 * réglages enregistrés.
 */
export type SettingsDraft = {
  /** Seulement les réglages modifiés : le reste suit ceux enregistrés, même
   * s'ils changent entre-temps (autre onglet). */
  changes: Partial<Settings>;
  theme?: ThemePreference;
};
let draft: SettingsDraft | null = null;
const draftListeners = new Set<() => void>();
let merged: {
  saved: Settings;
  changes: Partial<Settings>;
  value: Settings;
} | null = null;

/** Retire du brouillon ce qui ne diffère plus des réglages enregistrés. */
function prune(next: SettingsDraft): SettingsDraft | null {
  const saved = settingsStore.get();
  const changes: Partial<Settings> = {};
  for (const key of Object.keys(next.changes) as (keyof Settings)[])
    if (next.changes[key] !== saved[key])
      (changes as Record<string, unknown>)[key] = next.changes[key];
  const theme =
    next.theme !== undefined && next.theme !== readThemePreference()
      ? next.theme
      : undefined;
  return Object.keys(changes).length || theme ? { changes, theme } : null;
}
function setDraft(next: SettingsDraft | null) {
  draft = next && prune(next);
  applyTheme(effectiveTheme());
  draftListeners.forEach((listener) => listener());
}

/** Réglages en vigueur sur le site : le brouillon, sinon ceux enregistrés. */
export function effectiveSettings(): Settings {
  const saved = settingsStore.get();
  if (!draft) return saved;
  if (merged?.saved !== saved || merged.changes !== draft.changes)
    merged = {
      saved,
      changes: draft.changes,
      value: { ...saved, ...draft.changes },
    };
  return merged.value;
}
export function effectiveTheme(): ThemePreference {
  return draft?.theme ?? readThemePreference();
}
// Le thème suit le brouillon, y compris quand le système change de mode.
setThemeResolver(effectiveTheme);
export function hasDraft() {
  return draft !== null;
}
export function subscribeDraft(listener: () => void) {
  draftListeners.add(listener);
  return () => void draftListeners.delete(listener);
}
function subscribeEffective(listener: () => void) {
  const unsubscribe = settingsStore.subscribe(listener);
  draftListeners.add(listener);
  return () => {
    unsubscribe();
    draftListeners.delete(listener);
  };
}
function subscribeEffectiveTheme(listener: () => void) {
  window.addEventListener("atelier:theme", listener);
  window.addEventListener("storage", listener);
  draftListeners.add(listener);
  return () => {
    window.removeEventListener("atelier:theme", listener);
    window.removeEventListener("storage", listener);
    draftListeners.delete(listener);
  };
}

export const useSettings = () =>
  useSyncExternalStore(
    subscribeEffective,
    effectiveSettings,
    () => settingsStore.initial,
  );
export const useEffectiveTheme = () =>
  useSyncExternalStore(
    subscribeEffectiveTheme,
    effectiveTheme,
    (): ThemePreference => "system",
  );
export const useHasDraft = () =>
  useSyncExternalStore(subscribeDraft, hasDraft, () => false);

/** Modifie le brouillon : appliqué au site, pas encore enregistré. */
export function editSettings(patch: Partial<Settings>) {
  setDraft({ changes: { ...draft?.changes, ...patch }, theme: draft?.theme });
}
export function editTheme(theme: ThemePreference) {
  setDraft({ changes: draft?.changes ?? {}, theme });
}
/** Remet tout aux valeurs par défaut, dans le brouillon. */
export function draftDefaults() {
  setDraft({ changes: { ...defaultSettings }, theme: "system" });
}
export function isDefault() {
  return (
    effectiveTheme() === "system" &&
    JSON.stringify(effectiveSettings()) === JSON.stringify(defaultSettings)
  );
}
/**
 * Écrit le brouillon dans le localStorage, par-dessus les réglages enregistrés
 * les plus récents. Faux si une écriture est refusée : ce qui n'a pas pu être
 * écrit reste dans le brouillon, toujours appliqué, pour réessayer ou annuler.
 */
export function saveDraft() {
  const saving = draft;
  if (!saving) return true;
  // Écritures strictes : une écriture refusée ne change rien, et ce qui n'a
  // pas pu être écrit reste dans le brouillon.
  if (saving.theme && !saveThemePreference(saving.theme, { strict: true }))
    return false;
  if (
    Object.keys(saving.changes).length &&
    !settingsStore.set(
      { ...settingsStore.get(), ...saving.changes },
      { strict: true },
    )
  ) {
    setDraft({ changes: saving.changes });
    return false;
  }
  setDraft(null);
  return true;
}
/** Oublie le brouillon : le site revient aux réglages enregistrés. */
export function discardDraft() {
  setDraft(null);
}
/** Le thème choisi ailleurs (en-tête, autre onglet) l'emporte sur le brouillon. */
export function syncDraftTheme() {
  if (draft?.theme) setDraft({ ...draft, theme: undefined });
}

let lastAccent: { hex: string; result: AccentResult } | null = null;
/** Palette de l'accent libre, avec son rapport de lisibilité. */
export function customAccent(hex: string): AccentResult {
  if (lastAccent?.hex !== hex)
    lastAccent = {
      hex,
      result: buildAccent(BASE_PALETTE, "custom", accentFromColor(hex)),
    };
  return lastAccent.result;
}

export function computeApplied(s: Settings): AppliedSettings {
  const customAvatar = s.avatar === "custom";
  return {
    version: BASE_PALETTE_VERSION,
    attrs: {
      // Valeurs par défaut sans attribut : rien ne change sur <html> au
      // chargement d'un visiteur qui n'a rien réglé (pas de recalcul de style).
      "data-accent": s.accent === "foret" && !s.highContrast ? null : s.accent,
      "data-sidebar-style": s.sidebarStyle === "ancree" ? "ancree" : null,
      "data-home-icons": s.homeIcons === "stickers" ? "stickers" : null,
      "data-motion": s.reduceMotion ? "reduce" : null,
      "data-contrast": s.highContrast ? "high" : null,
      "data-links": s.underlineLinks ? "underline" : null,
      "data-avatar": s.avatar === "abricot" || customAvatar ? null : s.avatar,
      "data-assistant": s.assistantHidden
        ? "hidden"
        : s.assistantLayout === "bulle"
          ? null
          : s.assistantLayout,
    },
    vars: {
      "--radius-scale": s.radiusScale === 1 ? null : String(s.radiusScale),
      "--guest-avatar-bg": customAvatar ? s.customAvatar : null,
      "--guest-avatar-ink": customAvatar ? readableInk(s.customAvatar) : null,
    },
    css: s.accent === "custom" ? customAccent(s.customAccent).css : "",
  };
}

/**
 * Applique les réglages en vigueur. Seuls les réglages enregistrés sont mis
 * en cache pour le prochain chargement, jamais un brouillon.
 */
export function applyEffective() {
  if (draft) replayApplied(computeApplied(effectiveSettings()));
  else applySettings(settingsStore.get());
}

/**
 * Au chargement : SETTINGS_INIT a déjà rejoué le cache. S'il correspond aux
 * réglages enregistrés et à la palette actuelle, il n'y a rien à recalculer
 * (la palette d'un accent libre coûte quelques dizaines de millisecondes).
 */
export function applyOnLoad() {
  const saved = settingsStore.get();
  try {
    const cached = JSON.parse(
      localStorage.getItem(APPLIED_KEY) ?? "null",
    ) as AppliedSettings | null;
    if (
      !draft &&
      cached?.version === BASE_PALETTE_VERSION &&
      cached.source === JSON.stringify(saved)
    )
      return;
  } catch {
    /* Cache illisible : on recalcule. */
  }
  applyEffective();
}

/** Applique les réglages et met leur rendu en cache pour le prochain chargement. */
export function applySettings(s: Settings) {
  const applied = computeApplied(s);
  replayApplied(applied);
  try {
    // Réglages par défaut : rien à rejouer, et rien à laisser dans le
    // navigateur d'un visiteur qui n'a jamais ouvert la page Réglages.
    if (JSON.stringify(s) === JSON.stringify(defaultSettings))
      localStorage.removeItem(APPLIED_KEY);
    else
      localStorage.setItem(
        APPLIED_KEY,
        JSON.stringify({ ...applied, source: JSON.stringify(s) }),
      );
  } catch {
    /* Storage denied: the settings apply for this visit only. */
  }
}
