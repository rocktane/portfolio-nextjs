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
  // Attend que la carte ne bouge plus (polices chargées, mise en page finie).
  await page.evaluate(async () => {
    await document.fonts.ready;
    let last = "";
    for (;;) {
      const r = document.querySelector(".stats-map > svg")!.getBoundingClientRect();
      const key = `${r.x},${r.y},${r.width},${r.height}`;
      if (key === last) return;
      last = key;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  });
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

// Pays de petite audience, pour dépasser le classement de huit pays et avoir
// des pays trop petits pour l'atlas simplifié (Singapour, Hong Kong,
// Gibraltar) ou sans contour propre (La Réunion, dans celui de la France).
const SMALL_AUDIENCE = { SG: 2, HK: 1, ES: 1, IT: 1, BE: 1, CH: 1, GB: 1, JP: 1, GI: 1, RE: 1, BR: 0 };

async function mockCountries(page: Page, failDays?: number) {
  await page.route("https://visites.23o.dev/visitors**", async (route) => {
    const days = Number(new URL(route.request().url()).searchParams.get("days"));
    if (days === failDays) return route.fulfill({ status: 503, body: "{}" });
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
          { id: "akolyt", name: "akolyt", domain: "akolyt.fr", visitors: 9, series: Array(days).fill(0), countries: SMALL_AUDIENCE },
        ],
      }),
    });
  });
}

const panelHeight = async (page: Page) =>
  (await page.locator(".stats-panel").boundingBox())!.height;

test("stats page switches to a world map with per-country detail on hover", async ({
  page,
}) => {
  await mockCountries(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/statistiques");
  await expect(page.locator(".stats-legend-value").first()).toBeVisible();
  const graphHeight = await panelHeight(page);
  await page.getByRole("button", { name: "Carte" }).click();
  await expect(page.getByRole("button", { name: "Carte" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stats-chart")).toBeHidden();
  await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
  // Même hauteur que le graphique : pas de saut de page en changeant de vue.
  expect(Math.abs((await panelHeight(page)) - graphHeight)).toBeLessThan(1);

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

  // Au-dessus de l'océan, plus de bulle ni de pays entouré.
  const ocean = (await page.locator(".stats-map > svg").boundingBox())!;
  await page.mouse.move(ocean.x + ocean.width * 0.3, ocean.y + ocean.height * 0.62);
  await expect(tip).toHaveCount(0);
  await expect(page.locator(".stats-map .is-active")).toHaveCount(0);

  // Un petit pays absent de l'atlas simplifié est signalé par un point.
  const singapore = page.locator('.stats-map-dot[data-code="SG"]');
  await singapore.hover();
  await expect(tip).toContainText("Singapour");
  await expect(tip).toContainText("2 visiteurs");
  for (const code of ["HK", "GI", "RE"])
    await expect(page.locator(`.stats-map-dot[data-code="${code}"]`)).toHaveCount(1);
  await page.locator('.stats-map-dot[data-code="RE"]').hover();
  await expect(tip).toContainText("La Réunion");
  // Chaque point garde sa propre zone à viser.
  const covered = await page.evaluate(() =>
    [...document.querySelectorAll<SVGCircleElement>(".stats-map-dot")]
      .filter((dot) => {
        const r = dot.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== dot;
      })
      .map((dot) => dot.dataset.code),
  );
  expect(covered).toEqual([]);
  // Un territoire sans contour propre reste visible sans visiteur.
  await page.locator('.stats-map-dot[data-code="GP"]').hover();
  await expect(tip).toContainText("Guadeloupe");
  await expect(tip).toContainText("Aucun visiteur");

  // Classement des pays, qui suit la période.
  const list = page.locator(".stats-countries li[tabindex]");
  await expect(list).toHaveCount(8);
  await expect(page.locator(".stats-countries-more")).toHaveText("+ 5 autres pays");
  await expect(list.first()).toContainText("États-Unis40");
  await page.getByRole("button", { name: "7 j" }).click();
  await expect(list.first()).toContainText("États-Unis20");
  await list.nth(1).focus();
  await expect(list.nth(1).locator(".stats-country-card")).toHaveCSS("opacity", "1");
  await expect(page.locator('.stats-map path.is-active[data-code="FR"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Graphique" }).click();
  await expect(page.locator(".stats-series path")).toHaveCount(3);
  await expect(page.locator(".stats-map")).toBeHidden();
});

test("every country with visitors can be inspected from the keyboard", async ({ page }) => {
  await mockCountries(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/statistiques");
  await page.getByRole("button", { name: "Carte" }).click();
  const marks = page.locator(".stats-map-focus");
  // Treize pays ont des visiteurs, y compris hors du classement (Japon).
  await expect(marks).toHaveCount(13);
  const japan = page.getByRole("img", { name: "Japon : 1 visiteur" });
  await japan.focus();
  const tip = page.locator(".stats-map-tooltip");
  await expect(tip).toContainText("Japon");
  await expect(tip).toContainText("akolyt");
  await expect(page.locator('.stats-map path.is-active[data-code="JP"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
});

test("a failed map download can be retried", async ({ page }) => {
  await mockCountries(page);
  let blocked = 0;
  await page.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    // Le module des tracés est le seul à contenir les données des pays.
    if (body.includes('code:"SG"') && blocked++ === 0) return route.abort();
    await route.fulfill({ response, body });
  });
  await page.goto("/statistiques");
  await page.getByRole("button", { name: "7 j" }).click();
  await page.getByRole("button", { name: "Carte" }).click();
  await expect(page.getByText("La carte n’a pas pu être chargée.")).toBeVisible();
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
  await expect(page.locator(".stats-map")).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("button", { name: "Carte" })).toHaveAttribute("aria-pressed", "true");
  // Le rechargement rouvre aussi la période choisie.
  await expect(page.getByRole("button", { name: "7 j" })).toHaveAttribute("aria-pressed", "true");
});

test("an unavailable period keeps the map in place", async ({ page }) => {
  await mockCountries(page, 90);
  await page.goto("/statistiques");
  await page.getByRole("button", { name: "Carte" }).click();
  const svg = page.locator(".stats-map > svg");
  await expect(svg).toBeVisible();
  await svg.evaluate((el) => ((el as unknown as { kept: boolean }).kept = true));
  // Période chargée et transitions finies avant de passer à la période en échec.
  await expect(page.locator(".stats-legend-value").first()).toHaveText(/\d/);
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "90 j" }).click();
  await expect(page.getByText("Statistiques indisponibles pour le moment.")).toBeVisible();
  // Le graphique masqué n'anime pas ses courbes de chargement en attendant.
  const mutations = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let count = 0;
        const observer = new MutationObserver((list) => (count += list.length));
        observer.observe(document.querySelector(".stats-chart")!, {
          subtree: true,
          attributes: true,
          childList: true,
        });
        setTimeout(() => {
          observer.disconnect();
          resolve(count);
        }, 500);
      }),
  );
  expect(mutations).toBe(0);
  await page.getByRole("button", { name: "30 j" }).click();
  await expect(svg).toBeVisible();
  expect(await svg.evaluate((el) => (el as unknown as { kept?: boolean }).kept)).toBe(true);
});

test("the map never changes the page height on a narrow phone", async ({ page }) => {
  await mockCountries(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/statistiques");
  await expect(page.locator(".stats-legend-value").first()).toBeVisible();
  await expect(page.locator(".stats-countries li[tabindex]")).toHaveCount(8);
  const before = await panelHeight(page);
  await page.getByRole("button", { name: "Carte" }).click();
  await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
  expect(Math.abs((await panelHeight(page)) - before)).toBeLessThan(1);

  // La fiche d'un pays du classement reste dans l'écran.
  const items = page.locator(".stats-countries li[tabindex]");
  for (let i = 0; i < 8; i++) {
    await items.nth(i).focus();
    const card = (await items.nth(i).locator(".stats-country-card").boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("a tapped country keeps its popover until another tap", async ({ page }) => {
    await mockCountries(page);
    await page.goto("/statistiques");
    await page.getByRole("button", { name: "Carte" }).tap();
    await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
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

  test("scrolling from the map does not pin a country", async ({ page }) => {
    await mockCountries(page);
    await page.goto("/statistiques");
    await page.getByRole("button", { name: "Carte" }).tap();
    await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
    const [x, y] = await pointIn(page, "BR");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.synthesizeScrollGesture", {
      x: Math.round(x),
      y: Math.round(y),
      yDistance: -120,
      gestureSourceType: "touch",
      speed: 600,
    });
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.locator(".stats-map-tooltip")).toHaveCount(0);
  });

  test("an open popover stays while scrolling from the map", async ({ page }) => {
    await mockCountries(page);
    await page.goto("/statistiques");
    await page.getByRole("button", { name: "Carte" }).tap();
    await expect(page.locator('.stats-map-hit[data-code="FR"]')).toHaveCount(1);
    await page.touchscreen.tap(...(await pointIn(page, "US")));
    await expect(page.locator(".stats-map-tooltip")).toContainText("États-Unis");
    const ocean = (await page.locator(".stats-map > svg").boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    // Le geste envoie pointerdown puis pointercancel : ce n'est pas un appui.
    await cdp.send("Input.synthesizeScrollGesture", {
      x: Math.round(ocean.x + ocean.width * 0.3),
      y: Math.round(ocean.y + ocean.height * 0.62),
      yDistance: -80,
      gestureSourceType: "touch",
      speed: 600,
    });
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.locator(".stats-map-tooltip")).toContainText("États-Unis");
  });
});
