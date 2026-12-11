export type ThemePreference = "light" | "system" | "dark";
export const THEME_KEY = "atelier.theme";
let sessionPreference: ThemePreference = "system";
let storageWritable = true;
export function readThemePreference(): ThemePreference {
  if (!storageWritable) return sessionPreference;
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return sessionPreference;
  }
}
export function applyTheme(preference: ThemePreference) {
  const dark =
    preference === "dark" ||
    (preference === "system" &&
      matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePreference = preference;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#0c2018" : "#f5f7f4");
}
/** Préférence à afficher : celle enregistrée, ou l'aperçu de la page Réglages. */
let resolveTheme: () => ThemePreference = readThemePreference;
export function setThemeResolver(resolver: () => ThemePreference) {
  resolveTheme = resolver;
}
/**
 * Faux si la préférence n'a pas pu être enregistrée. Elle reste alors
 * appliquée pour la visite, sauf avec `strict` : rien ne change.
 */
export function saveThemePreference(
  preference: ThemePreference,
  { strict = false } = {},
) {
  try {
    if (preference === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, preference);
    storageWritable = true;
  } catch {
    if (strict) return false;
    storageWritable = false;
  }
  sessionPreference = preference;
  applyTheme(preference);
  window.dispatchEvent(new Event("atelier:theme"));
  return storageWritable;
}
export function subscribeTheme(listener: () => void) {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const sync = () => {
    applyTheme(resolveTheme());
    listener();
  };
  const storage = (event: StorageEvent) => {
    if (event.key !== THEME_KEY && event.key !== null) return;
    storageWritable = true;
    sync();
  };
  sync();
  system.addEventListener("change", sync);
  window.addEventListener("storage", storage);
  window.addEventListener("atelier:theme", listener);
  return () => {
    system.removeEventListener("change", sync);
    window.removeEventListener("storage", storage);
    window.removeEventListener("atelier:theme", listener);
  };
}
// Runs in <head>, before the app paints, including when storage is blocked.
export const THEME_INIT = `(function(){var t='system';try{var s=localStorage.getItem('${THEME_KEY}');if(s==='light'||s==='dark')t=s;}catch(e){}var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.dataset.themePreference=t;})();`;
