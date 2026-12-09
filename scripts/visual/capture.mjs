// Captures pleine page et états ouverts des overlays, pour comparer avant/après.
// Usage : node scripts/visual/capture.mjs <dossier> [baseURL]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? "screenshots/after";
const base = process.argv[3] ?? "http://localhost:3201";
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
mkdirSync(out, { recursive: true });

const viewports = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const themes = ["light", "dark"];
const pages = {
  accueil: "/",
  projets: "/projets",
  "projet-safee": "/projets/safee",
  parcours: "/parcours",
  contact: "/contact",
  statistiques: "/statistiques",
  favoris: "/favoris",
  labo: "/labo",
  "a-essayer": "/a-essayer",
  archives: "/archives",
};

const settle = async (page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
};

// Chaque état ouvert : page de départ, action qui l'ouvre.
const overlays = {
  "overlay-palette": [
    "/",
    async (page) => {
      await page.keyboard.press("Control+k");
      await page.getByRole("dialog", { name: "Rechercher" }).waitFor();
    },
  ],
  "overlay-palette-filtre": [
    "/",
    async (page) => {
      await page.keyboard.press("Control+k");
      await page.keyboard.type("swift");
      await page.keyboard.press("ArrowDown");
    },
  ],
  "overlay-theme": [
    "/",
    async (page, viewport) => {
      const target =
        viewport === "mobile"
          ? page.locator(".theme-cycle")
          : page.getByRole("radiogroup", { name: "Thème" }).getByRole("radio").first();
      await target.focus();
    },
  ],
  "overlay-app-modal": [
    "/a-essayer",
    async (page) => {
      await page.getByRole("button", { name: "Détails de Frsque", exact: true }).click();
      await page.getByRole("dialog").waitFor();
    },
  ],
  "overlay-kanban-carte": [
    "/projets",
    async (page) => {
      const kanban = page.getByRole("button", { name: "Vue kanban" });
      if (await kanban.isVisible()) await kanban.click();
      await page.getByRole("button", { name: /^Ouvrir / }).first().click();
      await page.getByRole("dialog").waitFor();
    },
  ],
  "overlay-kanban-colonne": [
    "/projets",
    async (page) => {
      const kanban = page.getByRole("button", { name: "Vue kanban" });
      if (await kanban.isVisible()) await kanban.click();
      await page.locator("summary[aria-label^='Actions de la colonne']").first().click();
    },
  ],
  "overlay-vue-tooltip": [
    "/projets",
    async (page) => {
      await page.getByRole("button", { name: "Vue grille" }).focus();
    },
  ],
  "overlay-parcours-filtre": [
    "/parcours",
    async (page) => {
      await page.getByRole("button", { name: "Filtrer", exact: true }).click();
    },
  ],
  "overlay-parcours-proprietes": [
    "/parcours",
    async (page) => {
      await page.getByRole("button", { name: "Propriétés", exact: true }).click();
    },
  ],
  "overlay-parcours-fiche": [
    "/parcours",
    async (page) => {
      await page.locator(".notion-row-title").first().click();
      await page.getByRole("dialog").waitFor();
    },
  ],
  "overlay-menu-mobile": [
    "/",
    async (page, viewport) => {
      if (viewport !== "mobile") return false;
      await page.locator(".mobile-menu-toggle").click();
    },
  ],
};

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {},
);
const failures = [];
for (const [viewport, size] of Object.entries(viewports)) {
  for (const theme of themes) {
    const context = await browser.newContext({
      viewport: size,
      deviceScaleFactor: 1,
      colorScheme: theme,
      reducedMotion: "reduce",
      isMobile: viewport === "mobile",
      hasTouch: viewport === "mobile",
      locale: "fr-FR",
      timezoneId: "Europe/Paris",
    });
    await context.addInitScript((t) => {
      try {
        localStorage.setItem("atelier.theme", t);
      } catch {}
    }, theme);
    // Le réseau externe (météo, statistiques) est coupé pour des captures stables.
    await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
    const freeze = `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}`;
    const shoot = async (name, path, action) => {
      if (only && !only.test(name)) return;
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2026-12-01T10:00:00+01:00"));
      try {
        await page.goto(base + path, { waitUntil: "networkidle" });
        await page.addStyleTag({ content: freeze });
        await settle(page);
        let full = true;
        if (action) {
          if ((await action(page, viewport)) === false) return;
          full = false;
          await settle(page);
        }
        await page.screenshot({
          path: join(out, `${name}-${viewport}-${theme}.png`),
          fullPage: full,
          animations: "disabled",
        });
      } catch (error) {
        failures.push(`${name}-${viewport}-${theme}: ${error.message.split("\n")[0]}`);
      } finally {
        await page.close();
      }
    };
    for (const [name, path] of Object.entries(pages)) await shoot(name, path);
    for (const [name, [path, action]] of Object.entries(overlays))
      await shoot(name, path, action);
    await context.close();
  }
}
await browser.close();
if (failures.length) {
  console.error("Échecs :\n" + failures.join("\n"));
  process.exitCode = 1;
}
console.log("Captures dans", out);
