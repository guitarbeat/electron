import { test as base, expect } from "@playwright/test";

/**
 * Every spec runs against the local dev server, which proxies /api/omdb and /api/tvmaze to the real
 * services. CI has no OMDb key, so those calls 500 and add noise or flakiness. Stub them by default;
 * a spec that needs specific metadata registers its own route, which takes precedence.
 */
export const test = base.extend<{ stubMetadataApis: void }>({
  stubMetadataApis: [
    async ({ page }, use) => {
      await page.route("**/api/omdb**", (route) => {
        const url = new URL(route.request().url());
        const body = url.searchParams.has("s")
          ? { Search: [], totalResults: "0", Response: "False", Error: "Movie not found!" }
          : { Response: "False", Error: "Movie not found!" };
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
      });
      await page.route("**/api/tvmaze**", (route) => route.fulfill({ contentType: "application/json", body: "[]" }));
      await use();
    },
    { auto: true },
  ],
});

export { expect };
export type { Page, Locator } from "@playwright/test";
