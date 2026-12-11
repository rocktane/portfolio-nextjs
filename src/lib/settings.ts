import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local-store";
import {
  applyTheme,
  readThemePreference,
  saveThemePreference,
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
export type SettingsDraft = { settings: Settings; theme: ThemePreference };
let draft: SettingsDraft | null = null;
const draftListeners = new Set<() => void>();

function sameAsSaved(next: SettingsDraft) {
  return (
    next.theme === readThemePreference() &&
    JSON.stringify(next.settings) === JSON.stringify(settingsStore.get())
  );
}
function setDraft(next: SettingsDraft | null) {
  draft = next && !sameAsSaved(next) ? next : null;
  applyTheme(effectiveTheme());
  draftListeners.forEach((listener) => listener());
}

/** Réglages en vigueur sur le site : le brouillon, sinon ceux enregistrés. */
export function effectiveSettings(): Settings {
  return draft?.settings ?? settingsStore.get();
}
export function effectiveTheme(): ThemePreference {
  return draft?.theme ?? readThemePreference();
}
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
  setDraft({
    settings: { ...effectiveSettings(), ...patch },
    theme: effectiveTheme(),
  });
}
export function editTheme(theme: ThemePreference) {
  setDraft({ settings: effectiveSettings(), theme });
}
/** Remet tout aux valeurs par défaut, dans le brouillon. */
export function draftDefaults() {
  setDraft({ settings: defaultSettings, theme: "system" });
}
export function isDefault() {
  return (
    effectiveTheme() === "system" &&
    JSON.stringify(effectiveSettings()) === JSON.stringify(defaultSettings)
  );
}
/** Écrit le brouillon dans le localStorage. Faux si le stockage est refusé. */
export function saveDraft() {
  const saving = draft;
  if (!saving) return true;
  draft = null;
  const persisted = settingsStore.set(saving.settings);
  if (saving.theme !== readThemePreference()) saveThemePreference(saving.theme);
  setDraft(null);
  return persisted;
}
/** Oublie le brouillon : le site revient aux réglages enregistrés. */
export function discardDraft() {
  setDraft(null);
}
/** Le thème changé ailleurs (en-tête, autre onglet) l'emporte sur le brouillon. */
export function syncDraftTheme() {
  if (draft) setDraft({ ...draft, theme: readThemePreference() });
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
  if (draft) replayApplied(computeApplied(draft.settings));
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
