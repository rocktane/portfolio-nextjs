import { expect, test, type Page } from "@playwright/test";

// Le serveur de test tourne avec CHAT_MOCK=1 : réponses simulées, sans clé.

const launcher = (page: Page) =>
  page.getByRole("button", { name: "Poser une question sur Yohan" });
const question = (page: Page) =>
  page.getByRole("textbox", { name: "Votre question" });
const panel = (page: Page) => page.locator(".assistant-panel");
const ask = (page: Page) =>
  page.getByRole("button", { name: /^Poser une question/ });

test.describe("assistant du portfolio", () => {
  test("répond à une suggestion en flux, avec des liens cliquables", async ({
    page,
  }) => {
    await page.goto("/projets");
    await launcher(page).click();
    await expect(ask(page)).toBeFocused();
    await expect(
      page.getByRole("heading", { name: "Assistant de Yohan" }),
    ).toBeVisible();
    await expect(panel(page)).toContainText("Une question sur Yohan");

    const suggestions = page
      .getByRole("list", { name: "Questions fréquentes" })
      .getByRole("button");
    await expect(suggestions).toHaveText([
      "Sur quoi travaille Yohan ?",
      "Est-il disponible ?",
      "Quelle est sa stack ?",
    ]);
    await suggestions.first().click();

    const user = panel(page).locator('[data-role="user"]');
    await expect(user).toHaveText("Sur quoi travaille Yohan ?");
    const answer = panel(page).locator('[data-role="assistant"]');
    await expect(answer).toContainText("Plus de détails sur le site.");
    await expect(answer.getByRole("link", { name: "Safee" })).toHaveAttribute(
      "href",
      "https://safee.fr",
    );
    await expect(answer.getByRole("link", { name: "Safee" })).toHaveAttribute(
      "target",
      "_blank",
    );
    await expect(answer.locator("li")).toHaveCount(2);
    await expect(answer.locator("strong")).toHaveText("Brower");
    await expect(
      page.getByRole("list", { name: "Questions fréquentes" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("tab", { name: "Conversation" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(question(page)).toBeFocused();

    // L'accueil propose ensuite de reprendre la conversation.
    await page.getByRole("tab", { name: "Accueil" }).click();
    await expect(
      page.getByRole("button", { name: /Reprendre la conversation/ }),
    ).toBeVisible();
  });

  test("se pilote au clavier : Entrée envoie, Échap ferme et rend le focus", async ({
    page,
  }) => {
    await page.goto("/contact");
    await launcher(page).focus();
    await page.keyboard.press("Enter");
    await expect(ask(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(question(page)).toBeFocused();

    await page.keyboard.type("Est-il disponible ?");
    await page.keyboard.press("Enter");
    await expect(panel(page).locator('[data-role="assistant"]')).toContainText(
      "Je n'ai pas cette information",
    );
    await expect(question(page)).toHaveValue("");

    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(launcher(page)).toBeFocused();

    // La conversation survit à la fermeture et à la navigation.
    await page.getByRole("link", { name: "Projets" }).first().click();
    await expect(page).toHaveURL(/\/projets$/);
    await launcher(page).click();
    await expect(panel(page).locator('[data-role="user"]')).toHaveText(
      "Est-il disponible ?",
    );
  });

  test("reste ouvert quand on clique dans la page, se ferme par la croix", async ({
    page,
  }) => {
    await page.goto("/parcours");
    await launcher(page).click();
    await expect(panel(page)).toBeVisible();
    await page.locator("h1").first().click();
    await expect(panel(page)).toBeVisible();
    await panel(page)
      .getByRole("button", { name: "Fermer l’assistant" })
      .click();
    await expect(panel(page)).toHaveCount(0);
    await expect(launcher(page)).toBeFocused();
  });

  test("limite la question à 500 caractères", async ({ page, request }) => {
    await page.goto("/");
    await launcher(page).click();
    await ask(page).click();
    await question(page).fill("x".repeat(600));
    await expect(question(page)).toHaveValue("x".repeat(500));
    await expect(page.locator(".assistant-counter")).toHaveText("500/500");

    const tooLong = await request.post("/api/chat", {
      data: {
        messages: [
          {
            id: "1",
            role: "user",
            parts: [{ type: "text", text: "x".repeat(501) }],
          },
        ],
      },
    });
    expect(tooLong.status()).toBe(400);
  });

  test("affiche l'erreur renvoyée par la route et permet de réessayer", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/api/chat", async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Trop de questions, réessayez dans un moment.",
          }),
        });
      } else {
        await route.continue();
      }
    });
    await page.goto("/");
    await launcher(page).click();
    await page.getByRole("button", { name: "Quelle est sa stack ?" }).click();
    const alert = panel(page).getByRole("alert");
    await expect(alert).toContainText("Trop de questions");
    await alert.getByRole("button", { name: "Réessayer" }).click();
    await expect(panel(page).locator('[data-role="assistant"]')).toContainText(
      "Réponse simulée",
    );
    await expect(panel(page).getByRole("alert")).toHaveCount(0);
  });

  test("occupe tout l'écran sur mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await launcher(page).click();
    await expect(ask(page)).toBeFocused();
    // Mesure une fois l'animation d'entrée terminée.
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });

  test("s'anime à l'ouverture et à la fermeture", async ({ page }) => {
    await page.goto("/");
    await launcher(page).click();
    await expect(panel(page)).toBeVisible();
    // L'entrée part de la bulle, puis le panneau se pose à pleine échelle.
    await expect
      .poll(() =>
        panel(page).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.opacity, s.scale];
        }),
      )
      .toEqual(["1", "none"]);
    await page.keyboard.press("Escape");
    // La sortie laisse le panneau monté le temps de s'effacer.
    await expect(panel(page)).toHaveAttribute("data-ending-style", "");
    await expect(panel(page)).toHaveCount(0);
  });

  test("se range à gauche du QR code du CV sur l'accueil", async ({ page }) => {
    await page.goto("/");
    const qr = await page.locator(".cv-qr").boundingBox();
    const bubble = await launcher(page).boundingBox();
    expect(qr && bubble).toBeTruthy();
    expect(bubble!.x + bubble!.width).toBeLessThanOrEqual(qr!.x);
  });
});
