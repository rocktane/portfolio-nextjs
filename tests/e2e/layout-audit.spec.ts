import { test, expect, type Page } from "@playwright/test";

const shotSizes = (page: Page) =>
  page
    .locator(".project-shot")
    .evaluateAll((shots) =>
      shots.map((shot) => {
        const box = shot.getBoundingClientRect();
        return { width: Math.round(box.width), height: Math.round(box.height) };
      }),
    );

test("catalog cards share one visual frame, whatever the source image ratio", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Geeft's visual is 2000×1400, Tamanotchi's 1280×800.
  await page.goto("/archives");
  const sizes = await shotSizes(page);
  expect(sizes).toHaveLength(2);
  expect(sizes[0]).toEqual(sizes[1]);
  expect(sizes[0].width / sizes[0].height).toBeCloseTo(1.6, 1);
});

test("app cards keep their title and description clear of the button at every width", async ({
  page,
}) => {
  for (const width of [320, 375, 768, 900, 1281, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/a-essayer", "/favoris"]) {
      await page.goto(path);
      const problems = await page
        .locator(".favorite-card")
        .evaluateAll((cards) =>
          cards.flatMap((card) => {
            const title = card.querySelector("h2")!;
            const text = card.querySelector(".favorite-info p")!;
            const button = card.querySelector(".favorite-get")!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(text);
            const words = range.getBoundingClientRect();
            const overlaps =
              words.right > button.left + 1 &&
              words.left < button.right &&
              words.bottom > button.top &&
              words.top < button.bottom;
            return [
              ...(title.scrollWidth > title.clientWidth
                ? [`truncated: ${title.textContent}`]
                : []),
              ...(overlaps ? [`overlaps button: ${title.textContent}`] : []),
            ];
          }),
        );
      expect(problems, `${path} at ${width}px`).toEqual([]);
    }
  }
});

test("list view stacks a full-width thumbnail above the text on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/projets?vue=liste");
  // Screenshots and the placeholder of projects without one (Travel Resolver).
  for (const title of ["Safee", "Travel Resolver"]) {
    const card = page
      .locator(".project-list .project-card")
      .filter({ has: page.getByRole("heading", { name: title }) });
    const box = (await card.boundingBox())!;
    const shot = (await card.locator(".project-shot").boundingBox())!;
    const info = (await card.locator(".project-card-info").boundingBox())!;
    expect(shot.width, title).toBeGreaterThan(box.width - 4);
    expect(shot.width / shot.height, title).toBeCloseTo(1.6, 1);
    expect(shot.y + shot.height, title).toBeLessThanOrEqual(info.y + 1);
  }
});
