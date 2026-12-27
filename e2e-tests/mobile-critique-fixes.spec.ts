import { test, expect, type Page } from "./fixtures";
import { sheetContrast } from "./contrast";

const guest = { hasAccess: false, currentUser: null, activeUsers: [], pinProtectedUsers: ["Aaron", "Electra"], usersMissingPins: [] };
const aaron = { hasAccess: true, currentUser: "Aaron", activeUsers: ["Aaron"], pinProtectedUsers: ["Aaron", "Electra"], usersMissingPins: [] };

// Synthetic sessions only. External requests are aborted and every API write is blocked,
// so nothing here reaches a live backend.
async function open(page: Page, session: object) {
  const writes: string[] = [];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const method = route.request().method();
    if (method !== "GET" && method !== "HEAD") {
      writes.push(method + " " + route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  await page.route("**/api/session", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(session) }));
  await page.route("**/api/state/**", (route) => route.request().method() === "GET"
    ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [], version: "v1", degraded: false }) })
    : route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  return writes;
}

const cream = "rgba(250, 246, 235, 0.72)";

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test.describe("mobile critique fixes at " + viewport.width + "px", () => {
    test.use({ viewport });

    test("Games and Messages both sit in the top-center notch as 44px targets", async ({ page }) => {
      await open(page, guest);
      const games = page.getByRole("button", { name: "Games", exact: true });
      const messages = page.getByRole("button", { name: "Messages", exact: true });
      await expect(games).toBeVisible();
      await expect(messages).toBeVisible();
      for (const button of [games, messages]) {
        // The boot entrance scales the notch buttons up from 0.76. The buttons are wider
        // than they are tall, so width can pass 44px while height is still ~43.7px.
        // Wait until the entrance transform is gone, then measure the resting size.
        await expect.poll(() => button.evaluate((el) => {
          for (let n: Element | null = el; n; n = n.parentElement) {
            if (getComputedStyle(n).transform !== "none") return false;
          }
          return true;
        })).toBe(true);
        await expect.poll(async () => {
          const b = (await button.boundingBox())!;
          return Math.min(b.width, b.height);
        }).toBeGreaterThanOrEqual(44);
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      }
      await messages.click();
      await expect(page.locator("#top-frame-messages")).toBeVisible();
      const panel = page.locator(".top-frame-panels");
      const footerBtn = page.getByRole("button", { name: /Sign in as Aaron or Electra to message/ });
      await expect(footerBtn).toBeVisible();
      await expect.poll(async () => {
        const panelBox = await panel.boundingBox();
        const btnBox = await footerBtn.boundingBox();
        if (!panelBox || !btnBox) return false;
        return btnBox.y >= panelBox.y && btnBox.y + btnBox.height <= Math.min(panelBox.y + panelBox.height, viewport.height) + 1;
      }).toBe(true);
    });

    test("the guest lock screen mutes Search, Filters & Settings, and Add", async ({ page }) => {
      await open(page, guest);
      await expect(page.locator(".guest-signin")).toBeVisible();
      for (const selector of [".y2k-library-search", ".y2k-add-form", ".y2k-command-dock__filters"]) {
        await expect(page.locator(selector)).toHaveAttribute("inert", "");
        expect(Number(await page.locator(selector).evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.6);
      }
      await page.locator(".movie-wall-filters__trigger").click({ timeout: 1500 }).catch(() => {});
      await expect(page.locator(".top-frame-panels")).toHaveAttribute("data-expanded", "false");
      await page.keyboard.press("/");
      await page.keyboard.press("Meta+k");
      await expect(page.locator(".y2k-library-search")).not.toHaveClass(/is-expanded/);
      await expect(page.locator(".y2k-add-form")).not.toHaveClass(/is-expanded/);
      await expect(page.getByText("Who's signing in?")).toHaveCount(0);
    });

    test("Date Added stays inside its sort pill and the settings sheet fades at the bottom while scrollable", async ({ page }) => {
      await open(page, aaron);
      await page.locator(".movie-wall-filters__trigger").click();
      await page.getByRole("tab", { name: /Genres/ }).click();
      const options = page.locator('.settings-menu__section[data-tone="sort"] .settings-menu__opt');
      await expect(options).toHaveCount(4);
      const problems = await options.evaluateAll((els) => els.flatMap((el) => {
        const label = el.querySelector("span")!;
        const box = el.getBoundingClientRect();
        const issues: string[] = [];
        if (label.scrollWidth > label.clientWidth + 1 || el.scrollWidth > el.clientWidth + 1) issues.push(el.textContent + " clips");
        if (box.right > window.innerWidth || box.left < 0) issues.push(el.textContent + " offscreen");
        return issues;
      }));
      expect(problems).toEqual([]);
      await expect(options.first()).toContainText("Date Added");

      await page.getByRole("tab", { name: /Preferences/ }).click();
      const panel = page.locator(".top-frame-panels");
      await expect(panel).toHaveAttribute("data-scroll-more", "true");
      expect(await panel.evaluate((el) => getComputedStyle(el, "::after").content)).not.toBe("none");
      await page.locator(".top-frame-panels__content").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(panel).toHaveAttribute("data-scroll-more", "false");
    });

    test("mobile touch targets in the PIN and settings drawers are at least 44px tall", async ({ page }) => {
      await open(page, guest);
      await page.getByRole("button", { name: "Sign in as Aaron (PIN required)" }).click();
      const close = page.locator(".pin-dialog-close");
      await expect(close).toBeVisible();
      const closeBox = (await close.boundingBox())!;
      expect(closeBox.width).toBeGreaterThanOrEqual(44);
      expect(closeBox.height).toBeGreaterThanOrEqual(44);
      // Custom keypad only: no text input that could summon the native keyboard or saved passwords.
      await expect(page.locator(".pin-dialog-panel input")).toHaveCount(0);
    });
  });
}

test.describe("settings touch targets and shared cream surfaces", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("settings tabs, chips, and the density stepper reach 44px on phones", async ({ page }) => {
    await open(page, aaron);
    await page.locator(".movie-wall-filters__trigger").click();
    for (const tab of await page.locator(".settings-menu__tab-btn").all()) {
      expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole("tab", { name: /Preferences/ }).click();
    const steps = page.locator(".wall-editor__step-btn");
    await expect(steps).toHaveCount(2);
    for (const step of await steps.all()) {
      const box = (await step.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("notch drawers share the warm-cream surface", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Games and Messages use the cream panel and Messages drops the L-brackets", async ({ page }) => {
    await open(page, guest);
    const panel = page.locator(".top-frame-panels");
    await page.getByRole("button", { name: "Games", exact: true }).click();
    await expect(page.locator("#top-frame-games")).toBeVisible();
    await expect(panel).toHaveCSS("background-color", cream);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Messages", exact: true }).click();
    const messages = page.locator("#top-frame-messages");
    await expect(messages).toBeVisible();
    await expect(panel).toHaveCSS("background-color", cream);
    const brackets = await messages.locator(".pixel-frame-corners").evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== "none").length);
    expect(brackets).toBe(0);
    expect(await sheetContrast(messages, ["h2"])).toBeGreaterThanOrEqual(4.5);
  });

  test("Who's signing in? uses the cream surface and readable text", async ({ page }) => {
    await open(page, guest);
    await page.getByRole("button", { name: "Messages", exact: true }).click();
    await page.getByRole("button", { name: /Sign in as Aaron or Electra/ }).click();
    const chooser = page.locator(".profile-chooser-dialog");
    await expect(chooser).toBeVisible();
    const tint = await page.locator(".account-pin-viewport").evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
    expect(tint).toBe(cream);
    expect(await sheetContrast(chooser, ["#profile-chooser-title", "#profile-chooser-desc"])).toBeGreaterThanOrEqual(4.5);
  });

  test("Filters & Settings cream reaches the bottom edge of the bottom-left notch", async ({ page }) => {
    await open(page, aaron);
    await page.locator(".movie-wall-filters__trigger").click();
    const panel = page.locator(".top-frame-panels");
    await expect(panel).toHaveAttribute("data-expanded", "true");
    const box = (await panel.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(900 - 1);
    await expect(panel).toHaveCSS("background-color", cream);
  });
});
