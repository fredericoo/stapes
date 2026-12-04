import { expect, test } from "@playwright/test";

const PUBLIC_PAGES = ["/", "/map", "/bestiary", "/ledger", "/items", "/changelog"];

test.describe("the public site", () => {
  test("hydrates every page without an error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    /**
     * A cold dev server optimises its dependencies on the first load and
     * reloads the page, logging errors that have nothing to do with the page.
     */
    await page.goto("/", { waitUntil: "networkidle" });
    errors.length = 0;

    for (const path of PUBLIC_PAGES) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test("replaces the suggested name with the first key typed", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const name = page.getByRole("textbox", { name: "Name" });
    await expect(name).not.toHaveValue("");
    await name.press("Q");
    await expect(name).toHaveValue("Q");
    await name.pressSequentially("uill");
    await expect(name).toHaveValue("Quill");
    await expect(page.getByRole("button", { name: "Create" })).toBeEnabled();
    await expect(page.getByRole("link", { name: "I have an account" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
  });

  test("goes from the bestiary to a creature and on to what it drops", async ({ page }) => {
    await page.goto("/bestiary", { waitUntil: "networkidle" });
    await page.getByRole("searchbox", { name: "Search the bestiary" }).fill("wolf");
    await page
      .getByRole("link", { name: /^Wolf\b/ })
      .first()
      .click();

    await expect(page).toHaveURL(/\/bestiary\/wolf$/);
    await expect(page.getByRole("heading", { level: 1, name: "Wolf" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Map of the island/ })).toBeVisible();

    await page.locator(".s-drops a").first().click();
    await expect(page).toHaveURL(/\/items\/[\w-]+$/);
  });

  test("sends an old catalogue link to the item's own page", async ({ page }) => {
    await page.goto("/items#iron-sword", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/items\/iron-sword$/);
    await expect(page.getByRole("heading", { level: 1, name: "Iron Sword" })).toBeVisible();
  });
});
