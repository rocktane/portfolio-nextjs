import { describe, expect, test } from "bun:test";
import {
  APPLIED_KEY,
  computeApplied,
  customAccent,
  defaultSettings,
  sanitizeSettings,
  SETTINGS_INIT,
  type Settings,
} from "@/lib/settings";
import {
  contrastRatio,
  PAIRS,
  parseColor,
  readableInk,
} from "@/lib/accent-palette";
import { BASE_PALETTE, BASE_PALETTE_VERSION } from "@/data/base-palette";

/** Exécute SETTINGS_INIT sur un faux document et renvoie ce qu'il a posé. */
function runInit(cached: string | null) {
  const attrs: Record<string, string> = {};
  const vars: Record<string, string> = {};
  const styles: string[] = [];
  const document = {
    documentElement: {
      setAttribute: (name: string, value: string) => (attrs[name] = value),
      style: {
        setProperty: (name: string, value: string) => (vars[name] = value),
      },
    },
    createElement: () => ({ id: "", textContent: "" }),
    head: {
      appendChild: (el: { textContent: string }) => styles.push(el.textContent),
    },
  };
  const localStorage = {
    getItem: (key: string) => (key === APPLIED_KEY ? cached : null),
  };
  new Function("document", "localStorage", SETTINGS_INIT)(
    document,
    localStorage,
  );
  return { attrs, vars, css: styles.join("") };
}
const nonNull = (record: Record<string, string | null>) =>
  Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, string] => entry[1] !== null,
    ),
  );

const custom: Settings = {
  ...defaultSettings,
  accent: "custom",
  customAccent: "#e0115f",
  radiusScale: 1.8,
  sidebarStyle: "ancree",
  assistantLayout: "panneau",
  reduceMotion: true,
  highContrast: true,
  underlineLinks: true,
  avatar: "custom",
  customAvatar: "#123456",
};

describe("réglages", () => {
  test("garde les valeurs valides et remplace les autres", () => {
    expect(
      sanitizeSettings({
        accent: "ocean",
        customAccent: "rouge",
        radiusScale: 9,
        reduceMotion: true,
        underlineLinks: "oui" as never,
      }),
    ).toEqual({ ...defaultSettings, accent: "ocean", reduceMotion: true });
  });

  test("reprend l'ancien réglage d'arrondi par préréglage", () => {
    expect(sanitizeSettings({ radius: "carre" } as never).radiusScale).toBe(0);
  });

  test("le script de <head> rejoue le rendu mis en cache", () => {
    const applied = computeApplied(custom);
    const replayed = runInit(JSON.stringify(applied));
    expect(replayed.attrs).toEqual(nonNull(applied.attrs));
    expect(replayed.vars).toEqual(nonNull(applied.vars));
    expect(replayed.css).toBe(applied.css);
    expect(replayed.css).toContain('[data-accent="custom"]');
  });

  test("ignore un cache absent, corrompu ou d'une autre palette", () => {
    const empty = { attrs: {}, vars: {}, css: "" };
    expect(runInit(null)).toEqual(empty);
    expect(runInit("{corrompu")).toEqual(empty);
    const stale = { ...computeApplied(custom), version: "ancienne" };
    expect(stale.version).not.toBe(BASE_PALETTE_VERSION);
    expect(runInit(JSON.stringify(stale))).toEqual(empty);
  });
});

describe("couleur libre", () => {
  const colors = [
    "#ffff00",
    "#ffffff",
    "#000000",
    "#ff00ff",
    "#00ffff",
    "#e0115f",
    "#7fff00",
    "#808080",
    "#f5deb3",
    "#1e90ff",
  ];

  test.each(colors)("%s reste lisible en clair et en sombre", (hex) => {
    const { report } = customAccent(hex);
    for (const theme of ["light", "dark"] as const)
      for (const pair of report[theme])
        expect(pair.ratio).toBeGreaterThanOrEqual(4.5);
  });

  // Toutes les paires corrigées, pas seulement celles du rapport : la
  // feuille générée est lue telle que le navigateur l'applique.
  test.each([...colors, "#40c080"])(
    "%s : toutes les paires texte/fond atteignent leur seuil",
    (hex) => {
      const blocks = customAccent(hex).css.split("}");
      for (const theme of ["light", "dark"] as const) {
        const block = blocks.find(
          (b) =>
            b.includes(`[data-theme="${theme}"]`) &&
            !b.includes("data-contrast"),
        )!;
        const tokens = Object.fromEntries(
          [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
            m[1],
            m[2],
          ]),
        );
        const value = (token: string) =>
          tokens[token] ?? BASE_PALETTE[theme][token];
        for (const [fg, bg, min] of PAIRS) {
          const ratio = contrastRatio(
            parseColor(value(fg)).rgb,
            parseColor(value(bg)).rgb,
          );
          expect(ratio, `${theme} ${fg} / ${bg}`).toBeGreaterThanOrEqual(min);
        }
      }
    },
  );

  test.each(colors)("les initiales de l'avatar %s sont lisibles", (hex) => {
    const ink = readableInk(hex);
    expect(
      contrastRatio(parseColor(ink).rgb, parseColor(hex).rgb),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
