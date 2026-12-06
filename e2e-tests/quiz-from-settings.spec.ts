import { test, expect, type Page } from "./fixtures";

async function open(page: Page) {
  await page.route("https://**/*", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("useMockData", "true"));
  await page.route("**/api/session", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ hasAccess: true, currentUser: "Aaron", activeUsers: ["Aaron"], pinProtectedUsers: [], usersMissingPins: [] }) }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".movie-library-grid .movie-item-details-hit-area").first()).toBeVisible();
}

// The movie quiz moved from the Settings sheet to the top "Activities and messages" dock.
const quizButtonIn = (page: Page) =>
  page.getByRole("region", { name: "Activities and messages" }).getByRole("button", { name: "Movie quiz", exact: true });

for (const viewport of [{ width: 1024, height: 640 }, { width: 390, height: 844 }]) {
  test.describe(`movie quiz from the activities dock at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("opens the quiz, collapses Settings, and Escape returns to the wall", async ({ page }) => {
      await open(page);
      const settings = page.getByRole("button", { name: "Settings", exact: true });
      await settings.click();
      const panel = page.locator('[data-notch-panel="settings"]');
      await expect(panel).toBeVisible();

      // Phones fold Pick / Messages / Movie quiz into one Activities control.
      // The dock's own Movie quiz button stays in the DOM but is not shown.
      const phone = viewport.width <= 600;
      const quizButton = phone
        ? page.getByRole("tab", { name: "Movie quiz", exact: true })
        : quizButtonIn(page);
      if (phone) {
        await page.getByRole("region", { name: "Activities and messages" }).getByRole("button", { name: "Activities", exact: true }).click();
        await expect(panel).toBeHidden();
      }
      await expect(quizButton).toBeInViewport({ ratio: 1 });
      await quizButton.click();

      const quiz = page.getByRole("dialog", { name: "Personality quiz" });
      await expect(quiz).toBeVisible();
      await expect(panel).toBeHidden();
      const start = quiz.getByRole("button", { name: "Start Quiz", exact: true });
      await expect(start).toBeInViewport({ ratio: 1 });
      await start.click();
      const firstAnswer = quiz.getByRole("button", { name: /Shortlist three great options/ });
      await expect(firstAnswer).toBeInViewport({ ratio: 1 });

      await page.keyboard.press("Escape");
      await expect(quiz).toBeHidden();
      // Closing the quiz returns to Settings. On a wide dock the opener keeps focus.
      await expect(phone ? settings : quizButton).toBeFocused();
    });
  });
}

test("keyboard: Movie quiz is reachable in the activities dock and opens with Enter", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await quizButtonIn(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Personality quiz" })).toBeVisible();
});
