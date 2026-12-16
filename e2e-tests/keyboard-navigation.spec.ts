import { test, expect, type Page } from "./fixtures";

const activeInside = (page: Page, selector: string) =>
  page.evaluate((s) => !!document.activeElement?.closest(s), selector);

test.describe("desktop arrow-key navigation", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test.beforeEach(async ({ page }) => {
    await page.route("https://**/*", route => route.abort());
    await page.addInitScript(() => localStorage.setItem("useMockData", "true"));
    await page.route("**/api/session", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ hasAccess: true, currentUser: "Aaron", activeUsers: ["Aaron"], pinProtectedUsers: ["Aaron", "Electra"], usersMissingPins: [] }) }));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).not.toHaveClass(/is-tv-runtime/);
    await expect(page.locator(".movie-library-grid .movie-item-details-hit-area").first()).toBeVisible();
  });

  test("arrows start on the wall, move across cards, and reach the notches", async ({ page }) => {
    // Nothing is focused after load; the first arrow lands on the wall instead of <body>.
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => activeInside(page, ".movie-library-grid")).toBe(true);
    const itemIndex = () => page.evaluate(() => {
      const item = document.activeElement?.closest(".movie-library-grid__item");
      return item ? [...item.parentElement!.children].indexOf(item) : -1;
    });
    const first = await itemIndex();
    await page.keyboard.press("ArrowRight");
    await expect.poll(itemIndex).toBe(first + 1);
    const search = page.getByRole("button", { name: "Search movies (/)", exact: true });
    await search.focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => activeInside(page, ".movie-library-grid")).toBe(true);
  });

  test("Settings menu traps arrows and Escape or Backspace returns to its notch", async ({ page }) => {
    const settings = page.getByRole("button", { name: "Filters", exact: true });
    await settings.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: "Filters & Settings", exact: true });
    await expect(menu).toBeVisible();
    await expect.poll(() => activeInside(page, '[role="dialog"]')).toBe(true);
    await menu.getByRole("button", { name: /Queue:/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(menu.getByRole("button", { name: /Watching:/ })).toBeFocused();
    for (const key of ["ArrowDown", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(key);
      await expect.poll(() => activeInside(page, '[role="dialog"]')).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(menu).not.toBeVisible();
    await expect(settings).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Backspace");
    await expect(menu).not.toBeVisible();
    await expect(settings).toBeFocused();
  });

  // Display switches live on Settings' Preferences tab; Spin & Match moved inside the Games menu.
  test("Preferences switches are one arrow apart and Games opens Spin & Match from the keyboard", async ({ page }) => {
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    const menu = page.getByRole("dialog", { name: "Filters & Settings", exact: true });
    await menu.getByRole("tab", { name: "Preferences", exact: true }).click();
    // The switches sit in a two-column grid: Moving wall | Menu sounds, then Status outlines | Dim watched.
    await menu.getByRole("switch", { name: "Moving wall", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(menu.getByRole("switch", { name: "Menu sounds", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("switch", { name: "Status outlines", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).not.toBeVisible();
    const games = page.getByRole("region", { name: "Activities and messages" }).getByRole("button", { name: "Games", exact: true });
    await games.focus();
    await page.keyboard.press("Enter");
    const gamesDialog = page.getByRole("dialog", { name: "Games", exact: true });
    await expect(gamesDialog).toBeVisible();
    await gamesDialog.getByRole("button", { name: /Spin & Match/i }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Movie picker", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Movie picker", exact: true })).not.toBeVisible();
    await expect(games).toBeFocused();
  });

  test("chat opens from the keyboard, keeps arrows inside, and closes back to its button", async ({ page }) => {
    const chat = page.getByRole("button", { name: "Messages", exact: true });
    await chat.focus();
    await page.keyboard.press("Enter");
    const dock = page.locator("#top-frame-messages");
    await expect(dock).toBeVisible();
    await expect.poll(() => activeInside(page, "#top-frame-messages")).toBe(true);
    await dock.getByRole("button").first().focus();
    for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]) {
      await page.keyboard.press(key);
      await expect.poll(() => activeInside(page, "#top-frame-messages")).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dock).not.toBeVisible();
    await expect(chat).toBeFocused();
  });

  // Details open as an in-place booklet on the wall (MovieInlineBooklet), not a modal dialog.
  test("movie details open in place from a card, focus moves inside, and Escape returns to the card", async ({ page }) => {
    const card = page.locator(".movie-library-grid [data-movie-id] .movie-item-details-hit-area").first();
    await card.focus();
    const id = await page.evaluate(() => document.activeElement?.closest("[data-movie-id]")?.getAttribute("data-movie-id"));
    await page.keyboard.press("Enter");
    const booklet = page.locator(`[data-movie-id="${id}"][role="region"][aria-label$=" booklet"]`);
    await expect(booklet).toBeVisible();
    await expect.poll(() => page.evaluate((movieId) => !!document.activeElement?.closest(`[data-movie-id="${movieId}"][role="region"]`), id)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(booklet).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[data-movie-id]")?.getAttribute("data-movie-id"))).toBe(id);
  });

  test("the booklet opens on Watch on Stremio and arrows walk its rows", async ({ page }) => {
    await page.locator(".movie-library-grid [data-movie-id] .movie-item-details-hit-area").first().click();
    const booklet = page.locator('.movie-library-grid [role="region"][aria-label$=" booklet"]');
    await expect(booklet).toBeVisible();
    const stremio = booklet.locator('[data-book-row="actions"] a.stremio-btn');
    await expect(stremio).toBeFocused();
    // Row keys are handled once the cover has finished turning.
    await page.waitForTimeout(500);
    await page.keyboard.press("ArrowRight");
    await expect(booklet.getByRole("button", { name: "Edit" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(stremio).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => activeInside(page, '[data-book-row="people"]')).toBe(true);
    await page.keyboard.press("ArrowDown");
    await expect(stremio).toBeFocused();
  });

  test("arrows edit text inside fields", async ({ page }) => {
    await page.getByRole("button", { name: "Search movies (/)", exact: true }).focus();
    await page.keyboard.press("Enter");
    const input = page.getByRole("searchbox", { name: "Search your watchlist" });
    await expect(input).toBeFocused();
    await input.fill("Dune");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(input).toBeFocused();
    expect(await input.evaluate((field: HTMLInputElement) => field.selectionStart)).toBe(2);
    await page.keyboard.press("Backspace");
    await expect(input).toHaveValue("Dne");
  });
});
