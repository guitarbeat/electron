import { test, expect, type Page } from "./fixtures";

async function open(page: Page) {
  await page.route("https://**/*", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("useMockData", "true"));
  await page.route("**/api/session", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ hasAccess: true, currentUser: "Aaron", activeUsers: ["Aaron"], pinProtectedUsers: [], usersMissingPins: [] }) }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".movie-library-grid .movie-item-details-hit-area").first()).toBeVisible();
}

// Compatibility Quiz, Matchmaker, and Spin & Match now live behind the single "Games" menu.
const gamesButtonIn = (page: Page) =>
  page.getByRole("region", { name: "Activities and messages" }).getByRole("button", { name: "Games", exact: true });

for (const viewport of [{ width: 1024, height: 640 }, { width: 390, height: 844 }]) {
  test.describe(`games menu at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("opens Games, launches Compatibility Quiz, collapses Settings, and returns focus to Games", async ({ page }) => {
      await open(page);
      const dock = page.getByRole("region", { name: "Activities and messages" });
      await expect(dock.getByRole("button", { name: "Movie quiz", exact: true })).toHaveCount(0);
      await expect(dock.getByRole("button", { name: "Pick a movie", exact: true })).toHaveCount(0);

      const settings = page.getByRole("button", { name: "Filters", exact: true });
      await settings.click();
      const panel = page.locator('[data-notch-panel="settings"]');
      await expect(panel).toBeVisible();

      const gamesButton = gamesButtonIn(page);
      await expect(gamesButton).toBeInViewport({ ratio: 1 });
      await gamesButton.click();

      const gamesMenu = page.getByRole("dialog", { name: "Games", exact: true });
      await expect(gamesMenu).toBeVisible();
      await expect(panel).toBeHidden();

      // Verify nothing overflows horizontally on phones or desktop
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      const quizItem = gamesMenu.getByRole("button", { name: /Compatibility Quiz/i });
      await expect(quizItem).toBeInViewport({ ratio: 1 });
      await expect(gamesMenu.getByRole("button", { name: /Matchmaker/i })).toBeInViewport({ ratio: 1 });
      await expect(gamesMenu.getByRole("button", { name: /Spin & Match/i })).toBeInViewport({ ratio: 1 });
      await quizItem.click();

      const quiz = page.getByRole("dialog", { name: "Personality quiz" });
      await expect(quiz).toBeVisible();
      await expect(gamesMenu).toBeHidden();
      const start = quiz.getByRole("button", { name: "Start Quiz", exact: true });
      await expect(start).toBeInViewport({ ratio: 1 });
      await start.click();
      const firstAnswer = quiz.getByRole("button", { name: /Shortlist three great options/ });
      await expect(firstAnswer).toBeInViewport({ ratio: 1 });

      await page.keyboard.press("Escape");
      await expect(quiz).toBeHidden();
      await expect(gamesButton).toBeFocused();
    });

    test("launches Matchmaker from the Games menu and Escape returns focus to Games", async ({ page }) => {
      await open(page);
      const gamesButton = gamesButtonIn(page);
      await gamesButton.click();

      const gamesMenu = page.getByRole("dialog", { name: "Games", exact: true });
      await expect(gamesMenu).toBeVisible();
      await gamesMenu.getByRole("button", { name: /Matchmaker/i }).click();

      const matchmaker = page.getByRole("dialog", { name: "Matchmaker" });
      await expect(matchmaker).toBeVisible();
      await expect(gamesMenu).toBeHidden();

      await page.keyboard.press("Escape");
      await expect(matchmaker).toBeHidden();
      await expect(gamesButton).toBeFocused();
    });
  });
}

test("keyboard: Games menu opens with Enter, focuses Compatibility Quiz, and Escape returns to Games", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const gamesButton = gamesButtonIn(page);
  await gamesButton.focus();
  await page.keyboard.press("Enter");

  const gamesMenu = page.getByRole("dialog", { name: "Games", exact: true });
  await expect(gamesMenu).toBeVisible();
  await expect(gamesMenu.getByRole("button", { name: /Compatibility Quiz/i })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(gamesMenu).toBeHidden();
  await expect(gamesButton).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(gamesMenu).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Personality quiz" })).toBeVisible();
});

test("deep links /#quiz and /#matchmaker still open their games directly", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("https://**/*", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("useMockData", "true"));
  await page.route("**/api/session", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ hasAccess: true, currentUser: "Aaron", activeUsers: ["Aaron"], pinProtectedUsers: [], usersMissingPins: [] }) }));

  await page.goto("/#quiz", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("dialog", { name: "Personality quiz" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Personality quiz" })).toBeHidden();

  await page.goto("/#matchmaker", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("dialog", { name: "Matchmaker" })).toBeVisible();
});

test("completing every question reaches a personality result", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await gamesButtonIn(page).click();
  const gamesMenu = page.getByRole("dialog", { name: "Games", exact: true });
  await expect(gamesMenu).toBeVisible();
  await gamesMenu.getByRole("button", { name: /Compatibility Quiz/i }).click();

  const quiz = page.getByRole("dialog", { name: "Personality quiz" });
  await expect(quiz).toBeVisible();
  await quiz.getByRole("button", { name: "Start Quiz", exact: true }).click();

  // Four multiple-choice questions: take the first option each time,
  // waiting for the page turn to land on the next question.
  const answers = [
    /Shortlist three great options/,
    /Quiet, beautifully made/,
    /The thoughtful lineup/,
    /Start quietly assembling a theory/,
  ];
  for (const [index, answer] of answers.entries()) {
    await quiz.getByRole("button", { name: answer }).filter({ visible: true }).first().click();
    console.log("quiz answered MC", index + 1);
    await expect(quiz.getByText(`${index + 2} of 7`)).toBeVisible({ timeout: 10000 });
    console.log("quiz at question", index + 2);
  }
  // Two agree/disagree questions.
  for (let i = 0; i < 2; i++) {
    await quiz.locator("button.quiz-retro-scale-option[aria-pressed=\"false\"]", { hasText: "Mostly me" }).filter({ visible: true }).first().click();
    console.log("quiz answered scale", i + 1);
    await expect(quiz.getByText(`${i + 6} of 7`)).toBeVisible({ timeout: 10000 });
    console.log("quiz at question", i + 6);
  }
  // Image choice: the mountain retreat, then the result should appear.
  const mountain = quiz.getByRole("button", { name: /quiet mountain retreat/i });
  await expect(mountain).toBeVisible();
  const photo = mountain.locator("img");
  await expect(photo).toHaveAttribute("src", /quiz-img-6\.png\?v=nb10/);
  await mountain.click();

  await expect(quiz.getByText(/Personality Match/i).first()).toBeVisible({ timeout: 10000 });
  await expect(quiz.getByRole("button", { name: /Back to movie night/i })).toBeVisible();
});
