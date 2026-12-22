import { test, expect, type Page } from "./fixtures";
import { sheetContrast } from "./contrast";

// Synthetic guest session only: every other API call and every external request is aborted.
async function openPicker(page: Page) {
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/session", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ hasAccess: false, currentUser: null, activeUsers: [], pinProtectedUsers: ["Aaron", "Electra"], usersMissingPins: [] }),
  }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const card = page.getByRole("button", { name: "Sign in as Aaron (PIN required)" });
  await expect(card).toBeVisible();
  return card;
}

async function expectScrimCleared(page: Page) {
  await expect(page.locator(".pin-dialog-panel")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-active-notch");
  await expect(page.locator("html")).not.toHaveAttribute("data-notch-scrim");
  await expect(page.locator(".dyn-notch-scrim")).toHaveAttribute("data-notch-scrim", "false");
  await expect(page.locator(".guest-signin")).toHaveCSS("filter", "none");
}

test.describe("PIN dialog on desktop 1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const [name, dismiss] of [
    ["Escape", (page: Page) => page.keyboard.press("Escape")],
    ["the close button", (page: Page) => page.getByRole("button", { name: "Close dialog" }).click()],
    ["a click outside", (page: Page) => page.mouse.click(300, 700)],
  ] as const) {
    test(`dismissing with ${name} clears the scrim and one click reopens it`, async ({ page }) => {
      const card = await openPicker(page);
      await card.click();
      const dialog = page.locator(".pin-dialog-panel");
      await expect(dialog).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-notch-scrim", "true");
      await expect(dialog.locator("form")).toBeFocused();
      await page.keyboard.press("1");
      await page.keyboard.press("2");
      await expect(dialog.getByRole("status")).toHaveText("2 of 4 digits entered");
      await page.keyboard.press("Backspace");
      await expect(dialog.getByRole("status")).toHaveText("1 of 4 digits entered");

      await dismiss(page);
      await expectScrimCleared(page);
      await card.click();
      await expect(dialog).toBeVisible();
    });
  }

  test("switching profile keeps the scrim until the dialog closes", async ({ page }) => {
    await (await openPicker(page)).click();
    await page.getByRole("button", { name: "Switch to Electra" }).click();
    await expect(page.locator('.pin-dialog-panel[data-pin-user="electra"]')).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-notch-scrim", "true");
    await page.getByRole("button", { name: "Close dialog" }).click();
    await expectScrimCleared(page);
  });
});

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
  test(`PIN text stays readable at ${viewport.width}px, including a wrong PIN`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const card = await openPicker(page);
    // The PIN check is answered here with a synthetic 401; it never reaches a server.
    await page.route("**/api/session/profile", (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Incorrect PIN" }) }));
    await card.click();
    const dialog = page.locator(".pin-dialog-panel");
    await expect(dialog.getByRole("button", { name: "Switch to Electra" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toHaveCount(0);
    expect(await sheetContrast(dialog, ["#pin-dialog-title", "#pin-dialog-desc"])).toBeGreaterThanOrEqual(4.5);
    for (const digit of ["1 ", "2 ABC", "3 DEF", "4 GHI"]) await dialog.getByRole("button", { name: digit }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Incorrect PIN. Please try again.");
    expect(await sheetContrast(dialog, ['[role="alert"]'])).toBeGreaterThanOrEqual(4.5);
  });
}
