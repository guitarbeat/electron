import { test, expect } from "./fixtures";

test.describe("Critical User Journey - Movies & Exploration", () => {
  test("user can browse the library, view movie details, and search for suggestions", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("useMockData", "true");
    });
    await page.route("**/api/session", async (route) => {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          hasAccess: true,
          currentUser: "Aaron",
          activeUsers: ["Aaron"],
          pinProtectedUsers: ["Aaron", "Electra"],
          usersMissingPins: [],
        }),
      });
    });
    await page.route("**/api/omdb**", async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has("s")) {
        await route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({
            Search: [
              {
                Title: "Flow State Test",
                Year: "2026",
                imdbID: "tt-flow-state-test",
                Type: "movie",
                Poster: "N/A",
              },
            ],
            Response: "True",
          }),
        });
        return;
      }
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ Response: "False", Error: "Movie not found!" }),
      });
    });
    await page.route("**/api/tvmaze**", async (route) => {
      await route.fulfill({ contentType: "application/json", body: "[]" });
    });

    // 1. Visit the home page
    await page.goto("/");

    // 2. Verify the movie workspace and expand the catalog search.
    await expect(
      page.getByRole("heading", { name: "Movies", level: 2, exact: true }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Add a movie or show (Cmd+K)", exact: true })
      .click();
    const searchInput = page.getByRole("combobox", {
      name: "Search movies and shows to add",
    });
    await expect(searchInput).toBeVisible();

    // 3. Verify movie items exist on the page
    const movieCards = page.locator(".movie-item-container");
    await expect(movieCards.first()).toBeVisible();

    // 4. Close the add menu (its scrim covers the wall), then open a known movie rather than a
    //    pending suggestion card.
    await page.keyboard.press("Escape");
    await expect(searchInput).toBeHidden();
    await page
      .getByRole("button", {
        name: 'View details for "Everything Everywhere All at Once"',
      })
      .click();

    // 5. Details open in place as a booklet on the wall (no modal since the inline-booklet redesign).
    const booklet = page.getByRole("region", {
      name: "Everything Everywhere All at Once booklet",
    });
    await expect(booklet).toBeVisible();
    await expect(
      booklet.getByRole("button", { name: "Page 1 of 2 (turned)" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("status").filter({ hasText: "1 booklet open" })).toBeVisible();

    // 6. Closing the booklet folds it back into its poster.
    await booklet.getByRole("button", { name: "Close booklet", exact: true }).click();
    await expect(booklet).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: 'View details for "Everything Everywhere All at Once"',
      }),
    ).toBeVisible();

    // 7. Choosing a catalog result adds it in one step and confirms with a toast.
    await page
      .getByRole("button", { name: "Add a movie or show (Cmd+K)", exact: true })
      .click();
    await searchInput.fill("Flow State");
    const catalogResult = page.getByRole("option", {
      name: /Flow State Test.*Movie.*2026/i,
    });
    await expect(catalogResult).toBeVisible();
    await catalogResult.click();
    await expect(page.getByText('"Flow State Test" added to movies!')).toBeVisible();
    await expect(
      page.getByRole("button", { name: 'View details for "Flow State Test"' }),
    ).toHaveCount(1);

    // 8. Creation is reversible from the success toast.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(
      page.getByRole("button", { name: 'View details for "Flow State Test"' }),
    ).toHaveCount(0);
  });
});
