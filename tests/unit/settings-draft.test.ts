import { beforeEach, describe, expect, test } from "bun:test";
import {
  APPLIED_KEY,
  applyEffective,
  defaultSettings,
  discardDraft,
  draftDefaults,
  editSettings,
  editTheme,
  effectiveSettings,
  effectiveTheme,
  hasDraft,
  isDefault,
  saveDraft,
  SETTINGS_KEY,
  settingsStore,
  syncDraftTheme,
} from "@/lib/settings";
import { saveThemePreference, THEME_KEY } from "@/lib/theme";

/* Un navigateur minimal : localStorage, <html> et les événements. */
const storage = new Map<string, string>();
const root = {
  dataset: {} as Record<string, string>,
  attributes: {} as Record<string, string>,
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  },
  removeAttribute(name: string) {
    delete this.attributes[name];
  },
  style: { setProperty() {}, removeProperty() {} },
};
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  },
  document: {
    documentElement: root,
    querySelector: () => null,
    getElementById: () => ({ textContent: "" }),
  },
  matchMedia: () => ({ matches: false }),
  window: Object.assign(new EventTarget(), {}),
});
globalThis.window.dispatchEvent = EventTarget.prototype.dispatchEvent.bind(
  globalThis.window,
);

beforeEach(() => {
  discardDraft();
  storage.clear();
  settingsStore.reset();
  root.attributes = {};
});

describe("brouillon des réglages", () => {
  test("s'applique au site sans rien écrire", () => {
    editSettings({ accent: "prune", reduceMotion: true });
    expect(hasDraft()).toBe(true);
    expect(effectiveSettings().accent).toBe("prune");
    expect(settingsStore.get().accent).toBe("foret");
    applyEffective();
    expect(root.attributes["data-accent"]).toBe("prune");
    expect(storage.has(SETTINGS_KEY)).toBe(false);
    // Le cache rejoué au chargement ne reflète jamais un brouillon.
    expect(storage.has(APPLIED_KEY)).toBe(false);
  });

  test("le thème du brouillon est appliqué, pas enregistré", () => {
    editTheme("dark");
    expect(effectiveTheme()).toBe("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(storage.has(THEME_KEY)).toBe(false);
    discardDraft();
    expect(root.dataset.theme).toBe("light");
  });

  test("enregistrer écrit réglages, thème et cache", () => {
    editSettings({ radiusScale: 1.8 });
    editTheme("dark");
    expect(saveDraft()).toBe(true);
    expect(hasDraft()).toBe(false);
    expect(JSON.parse(storage.get(SETTINGS_KEY)!).radiusScale).toBe(1.8);
    expect(storage.get(THEME_KEY)).toBe("dark");
    applyEffective();
    expect(JSON.parse(storage.get(APPLIED_KEY)!).vars["--radius-scale"]).toBe(
      "1.8",
    );
  });

  test("annuler revient aux réglages enregistrés", () => {
    editSettings({ accent: "ocean" });
    saveDraft();
    editSettings({ accent: "terracotta" });
    discardDraft();
    expect(effectiveSettings().accent).toBe("ocean");
  });

  test("revenir aux valeurs enregistrées efface le brouillon", () => {
    editSettings({ underlineLinks: true });
    editSettings({ underlineLinks: false });
    expect(hasDraft()).toBe(false);
  });

  test("tout réinitialiser passe par le brouillon", () => {
    editSettings({ accent: "prune", highContrast: true });
    editTheme("dark");
    saveDraft();
    expect(isDefault()).toBe(false);
    draftDefaults();
    expect(isDefault()).toBe(true);
    expect(effectiveSettings()).toEqual(defaultSettings);
    expect(settingsStore.get().accent).toBe("prune");
    saveDraft();
    expect(settingsStore.get()).toEqual(defaultSettings);
    expect(storage.has(THEME_KEY)).toBe(false);
  });

  test("un thème choisi dans l'en-tête l'emporte sur le brouillon", () => {
    editSettings({ accent: "prune" });
    editTheme("dark");
    saveThemePreference("light");
    syncDraftTheme();
    expect(effectiveTheme()).toBe("light");
    expect(effectiveSettings().accent).toBe("prune");
  });

  test("enregistrer garde ce qu'un autre onglet a enregistré entre-temps", () => {
    editSettings({ accent: "prune" });
    // Un autre onglet enregistre l'unité pendant que ce brouillon est ouvert.
    settingsStore.set({
      ...settingsStore.get(),
      temperatureUnit: "fahrenheit",
    });
    expect(effectiveSettings().temperatureUnit).toBe("fahrenheit");
    saveDraft();
    expect(settingsStore.get().accent).toBe("prune");
    expect(settingsStore.get().temperatureUnit).toBe("fahrenheit");
  });

  test("un échec d'écriture est signalé", () => {
    editSettings({ accent: "ocean" });
    const setItem = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    try {
      expect(saveDraft()).toBe(false);
      // Rien n'est considéré comme enregistré : le brouillon reste à
      // réessayer ou annuler, et le cache du chargement n'est pas touché.
      expect(hasDraft()).toBe(true);
      expect(settingsStore.get().accent).toBe("foret");
      expect(effectiveSettings().accent).toBe("ocean");
    } finally {
      globalThis.localStorage.setItem = setItem;
    }
    expect(saveDraft()).toBe(true);
    expect(settingsStore.get().accent).toBe("ocean");
  });

  test("un thème refusé reste dans le brouillon", () => {
    editSettings({ accent: "prune" });
    editTheme("dark");
    const setItem = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = (key: string, value: string) => {
      if (key === THEME_KEY) throw new Error("QuotaExceededError");
      setItem(key, value);
    };
    try {
      expect(saveDraft()).toBe(false);
      expect(effectiveTheme()).toBe("dark");
      expect(storage.has(THEME_KEY)).toBe(false);
      expect(hasDraft()).toBe(true);
    } finally {
      globalThis.localStorage.setItem = setItem;
    }
    expect(saveDraft()).toBe(true);
    expect(storage.get(THEME_KEY)).toBe("dark");
    expect(settingsStore.get().accent).toBe("prune");
  });
});
