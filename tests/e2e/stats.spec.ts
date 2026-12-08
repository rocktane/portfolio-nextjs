import { test, expect, type Page } from "@playwright/test";

const dates = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(2026, 10, 19 - n + 1 + i)).toISOString().slice(0, 10),
  );

test("stats page charts visitors of every site with range and hover", async ({
  page,
}) => {
  const requested: string[] = [];
  await page.route("https://visites.23o.dev/visitors**", async (route) => {
    const days = Number(new URL(route.request().url()).searchParams.get("days"));
    requested.push(String(days));
    const series = (k: number) => Array.from({ length: days }, (_, i) => (i * k) % 7);
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        generatedAt: "2026-11-19T12:00:00Z",
        timezone: "Europe/Paris",
        days,
        dates: dates(days),
        sites: [
          { id: "betterview", name: "BetterView", domain: "betterview.photos", visitors: days === 365 ? 400 : 40, series: series(2) },
          { id: "portfolio", name: "Portfolio", domain: "yohangouiran.com", visitors: 30, series: series(1) },
          { id: "akolyt", name: "akolyt", domain: "akolyt.fr", visitors: 20, series: series(3) },
          { id: "frsque", name: "frsque", domain: "frsque.app", visitors: 10, series: series(4) },
        ],
      }),
    });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/statistiques");
  const total = page.locator(".stats-total strong [aria-hidden]");
  // Même avec des données immédiates, le chargement reste affiché un moment.
  await expect(page.locator(".stats-skeleton-total")).toBeVisible();
  await expect(page.locator(".breadcrumbs")).toContainText("Statistiques");
  await expect(total).toHaveText("100");
  await expect(page.locator(".stats-series path")).toHaveCount(4);
  await expect(page.locator(".stats-legend-line")).toHaveCount(4);
  await expect(page.locator(".stats-legend li").first()).toContainText("Portfolio30");
  expect([...requested].sort()).toEqual(["30", "365", "7", "90"]);
  await expect(page.locator(".stats-source")).toHaveCount(0);

  // La carte remplit la hauteur disponible.
  const panel = (await page.locator(".stats-panel").boundingBox())!;
  expect(panel.height).toBeGreaterThan(560);

  // La carte de légende reste ouverte quand on y monte, et son lien est cliquable.
  const first = page.locator(".stats-legend li").first();
  await first.hover();
  const link = first.getByRole("link", { name: "yohangouiran.com ↗" });
  await expect(link).toHaveAttribute("href", "https://yohangouiran.com");
  await link.hover();
  await expect(link).toBeVisible();
  await expect(first.locator(".stats-legend-card")).toHaveCSS("opacity", "1");

  const chart = page.locator(".stats-chart > svg");
  const box = (await chart.boundingBox())!;
  expect(box.width).toBeGreaterThan(600);
  await page.mouse.move(box.x + box.width / 2, box.y + 120);
  await expect(page.locator(".stats-tooltip li")).toHaveCount(4);
  const range = (await page.locator(".stats-range-wrap .stats-range").boundingBox())!;
  const tip = (await page.locator(".stats-tooltip").boundingBox())!;
  expect(tip.y).toBeGreaterThanOrEqual(range.y + range.height);
  expect(Math.abs(tip.x + tip.width - (range.x + range.width))).toBeLessThan(2);

  await chart.focus();
  await page.keyboard.press("End");
  await expect(page.locator(".stats-tooltip strong")).toHaveText("19 nov.");

  await page.getByRole("button", { name: "1 an" }).click();
  await expect(page.getByRole("button", { name: "1 an" })).toHaveAttribute("aria-pressed", "true");
  // Le total et les courbes passent progressivement à la nouvelle période.
  await expect(total).not.toHaveText("460");
  await expect(total).toHaveText("460");
  await expect
    .poll(async () =>
      (await page.locator(".stats-series path").first().getAttribute("d"))
        ?.match(/C/g)?.length,
    )
    .toBe(52);
  expect(requested).toHaveLength(4);
});

test("range selector spans the card on mobile", async ({ page }) => {
  await page.route("https://visites.23o.dev/visitors**", (route) =>
    route.fulfill({ status: 502, body: "{}" }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/statistiques");
  const toolbar = (await page.locator(".stats-toolbar").boundingBox())!;
  const range = (await page.locator(".stats-range-wrap .stats-range").boundingBox())!;
  expect(Math.abs(range.width - toolbar.width)).toBeLessThan(2);
});

test("stats page reports an unavailable API", async ({ page }) => {
  await page.route("https://visites.23o.dev/visitors**", (route) =>
    route.fulfill({ status: 502, body: "{}" }),
  );
  await page.goto("/statistiques");
  await expect(page.getByText("Statistiques indisponibles pour le moment.")).toBeVisible();
});

test("loading curves wander, then morph into the data without being replaced", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("https://visites.23o.dev/visitors**", async (route) => {
    await gate;
    const days = Number(new URL(route.request().url()).searchParams.get("days"));
    const site = (id: string) => ({ id, name: id, domain: `${id}.fr`, visitors: 3, series: Array(days).fill(1) });
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        generatedAt: "",
        timezone: "Europe/Paris",
        days,
        dates: dates(days),
        sites: ["portfolio", "betterview", "akolyt", "frsque"].map(site),
      }),
    });
  });
  await page.goto("/statistiques");
  const paths = page.locator(".stats-series path");
  await expect(paths).toHaveCount(4);
  // Les noms des sites sont connus d'avance, seuls les chiffres attendent.
  await expect(page.locator(".stats-legend-name")).toHaveText(["Portfolio", "BetterView", "akolyt", "frsque"]);
  await expect(page.locator(".stats-legend .stats-skeleton-value")).toHaveCount(4);
  await page.locator(".stats-legend li").first().evaluate((el) => ((el as unknown as { mark: number }).mark = 1));
  await expect(page.locator(".stats-skeleton-total")).toBeVisible();
  const chartBox = (await page.locator(".stats-chart").boundingBox())!;
  expect(chartBox.height).toBeGreaterThanOrEqual(280);

  // Les courbes bougent pendant le chargement.
  const before = await paths.first().getAttribute("d");
  await expect.poll(() => paths.first().getAttribute("d")).not.toBe(before);

  // Les mêmes éléments <path> se déforment jusqu'aux données.
  await paths.first().evaluate((el) => ((el as unknown as { mark: number }).mark = 1));
  release();
  await expect(page.locator(".stats-total strong [aria-hidden]")).toHaveText("12");
  await expect
    .poll(async () => (await paths.first().getAttribute("d"))?.match(/C/g)?.length)
    .toBe(29);
  expect(await paths.first().evaluate((el) => (el as unknown as { mark?: number }).mark)).toBe(1);
  expect(await page.locator(".stats-legend li").first().evaluate((el) => (el as unknown as { mark?: number }).mark)).toBe(1);
});

// Point de l'écran situé dans le tracé (le plus grand) d'un pays.
async function pointIn(page: Page, code: string): Promise<[number, number]> {
  return page.evaluate((code) => {
    const paths = [...document.querySelectorAll<SVGPathElement>(
      `.stats-map path[data-code="${code}"]`,
    )];
    const path = paths.sort(
      (a, b) => b.getBBox().width * b.getBBox().height - a.getBBox().width * a.getBBox().height,
    )[0];
    const box = path.getBBox();
    const svg = path.ownerSVGElement!;
    for (let i = 1; i < 20; i++)
      for (let j = 1; j < 20; j++) {
        const point = svg.createSVGPoint();
        point.x = box.x + (box.width * i) / 20;
        point.y = box.y + (box.height * j) / 20;
        if (!path.isPointInFill(point)) continue;
        const screen = point.matrixTransform(path.getScreenCTM()!);
        return [screen.x, screen.y] as [number, number];
      }
    throw new Error(`no point in ${code}`);
  }, code);
}

async function mockCountries(page: Page) {
  await page.route("https://visites.23o.dev/visitors**", async (route) => {
    const days = Number(new URL(route.request().url()).searchParams.get("days"));
    const k = days === 7 ? 1 : 2;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        generatedAt: "2026-11-19T12:00:00Z",
        timezone: "Europe/Paris",
        days,
        dates: dates(days),
        sites: [
          { id: "portfolio", name: "Portfolio", domain: "yohangouiran.com", visitors: 20 * k, series: Array(days).fill(0), countries: { FR: 12 * k, DE: 3 } },
          { id: "betterview", name: "BetterView", domain: "betterview.photos", visitors: 30 * k, series: Array(days).fill(0), countries: { US: 20 * k, FR: 4 } },
        ],
      }),
    });
  });
}

test("stats page switches to a world map with per-country detail on hover", async ({
  page,
}) => {
  await mockCountries(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/statistiques");
  await expect(page.locator(".stats-legend-value").first()).toBeVisible();
  const height = async () =>
    (await page.locator(".stats-panel").boundingBox())!.height;
  const graphHeight = await height();
  await page.getByRole("button", { name: "Carte" }).click();
  await expect(page.getByRole("button", { name: "Carte" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stats-chart")).toBeHidden();
  await expect(page.locator(".stats-map")).toBeVisible();
  // Même hauteur que le graphique : pas de saut de page en changeant de vue.
  expect(Math.abs((await height()) - graphHeight)).toBeLessThan(1);
  await expect(page.locator(".stats-map-hit")).toHaveCount(3);

  // Survol d'un pays : total et détail par site.
  await page.mouse.move(...(await pointIn(page, "FR")));
  const tip = page.locator(".stats-map-tooltip");
  await expect(tip).toContainText("France");
  await expect(tip).toContainText("28 visiteurs");
  await expect(tip.locator("li").first()).toContainText("Portfolio24");
  await expect(tip.locator("li").nth(1)).toContainText("BetterView4");

  // Un pays sans visiteur s'affiche aussi.
  await page.mouse.move(...(await pointIn(page, "BR")));
  await expect(tip).toContainText("Brésil");
  await expect(tip).toContainText("Aucun visiteur");

  // Classement des pays, qui suit la période.
  const list = page.locator(".stats-countries li[tabindex]");
  await expect(list.first()).toContainText("États-Unis40");
  await page.getByRole("button", { name: "7 j" }).click();
  await expect(list.first()).toContainText("États-Unis20");
  await list.nth(1).focus();
  await expect(list.nth(1).locator(".stats-country-card")).toHaveCSS("opacity", "1");
  await expect(page.locator('.stats-map path.is-active[data-code="FR"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Graphique" }).click();
  await expect(page.locator(".stats-series path")).toHaveCount(2);
  await expect(page.locator(".stats-map")).toBeHidden();
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("a tapped country keeps its popover until another tap", async ({ page }) => {
    await mockCountries(page);
    await page.goto("/statistiques");
    await page.getByRole("button", { name: "Carte" }).tap();
    await expect(page.locator(".stats-map-hit")).toHaveCount(3);
    const tip = page.locator(".stats-map-tooltip");

    await page.touchscreen.tap(...(await pointIn(page, "US")));
    await expect(tip).toContainText("États-Unis");
    await page.waitForTimeout(600);
    await expect(tip).toContainText("États-Unis");

    // Un autre pays remplace la bulle.
    await page.touchscreen.tap(...(await pointIn(page, "FR")));
    await expect(tip).toContainText("France");
    await expect(tip).not.toContainText("États-Unis");

    // Un appui hors de la carte la ferme.
    const title = (await page.locator(".stats-total").boundingBox())!;
    await page.touchscreen.tap(title.x + 10, title.y + 10);
    await expect(tip).toHaveCount(0);
  });
});
