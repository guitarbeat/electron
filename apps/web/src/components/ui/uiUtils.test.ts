import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import {
  getShadowStyle,
  getSyncBannerContent,
  shouldShowSyncBanner,
  shouldWriteDriftFrame,
  TV_DRIFT_FRAME_MS,
} from "./uiUtils.ts";

describe("pageFlipUtils", () => {
describe("getShadowStyle", () => {
  it("returns 'none' when intensity is 0 or negative", () => {
    assert.strictEqual(getShadowStyle(0), "none");
    assert.strictEqual(getShadowStyle(-0.5), "none");
    assert.strictEqual(getShadowStyle(-10), "none");
  });

  it("calculates scaled box shadow for positive intensity", () => {
    // intensity = 0.5
    // offsetX = Math.round(4 * 0.5) = 2
    // offsetY = Math.round(6 * 0.5) = 3
    // blur = Math.round(34 * 0.5) = 17
    // alpha = Math.min(0.75 * 0.5, 1) = 0.375
    assert.strictEqual(getShadowStyle(0.5), "2px 3px 17px rgba(0, 0, 0, 0.375)");

    // intensity = 1.0
    // offsetX = Math.round(4 * 1) = 4
    // offsetY = Math.round(6 * 1) = 6
    // blur = Math.round(34 * 1) = 34
    // alpha = Math.min(0.75 * 1, 1) = 0.75
    assert.strictEqual(getShadowStyle(1), "4px 6px 34px rgba(0, 0, 0, 0.75)");
  });

  it("caps alpha at 1 for large intensity values", () => {
    // intensity = 2.0
    // alpha = Math.min(0.75 * 2, 1) = 1
    assert.strictEqual(getShadowStyle(2), "8px 12px 68px rgba(0, 0, 0, 1)");
  });
});
});

describe("syncBanner suite", () => {
describe("syncBanner", () => {
  describe("shouldShowSyncBanner", () => {
    it("returns true when sync is blocked", () => {
      assert.equal(shouldShowSyncBanner({ isBlocked: true }), true);
    });

    it("returns false when missing database pattern is detected in label", () => {
      assert.equal(
        shouldShowSyncBanner({ label: "DATABASE_URL is not configured" }),
        false,
      );
    });

    it("returns true for generic labels", () => {
      assert.equal(
        shouldShowSyncBanner({ label: "Some random sync warning" }),
        true,
      );
    });
  });

  describe("getSyncBannerContent", () => {
    it("returns appropriate content structure for blocked status", () => {
      const content = getSyncBannerContent({ isBlocked: true });
      assert.equal(content.title, "Sync conflict");
      assert.equal(content.badge, "Action needed");
      assert.equal(content.tone, "assertive");
      assert.equal(
        content.recommendedAction,
        "Refresh the page, then select Retry sync to resolve the conflict.",
      );
      assert.deepEqual(content.debugHints, [
        "Cause: remote sync conflict (local and shared edits diverged).",
        "Verify: reload the app and confirm both tabs show the latest shared state.",
        "Next step: retry sync after refresh.",
      ]);
      assert.match(content.occurredAt, /\d{1,2}:\d{2}:\d{2}/);
      assert.ok(content.copyPayload.startsWith(`[SYNC ERROR] ${content.occurredAt}\n`));
      assert.ok(content.copyPayload.includes("Problem: sync conflict — local and remote edits diverged."));
      assert.ok(content.copyPayload.includes("Fix: reload the page, then retry sync."));
    });

    it("returns appropriate content structure for network/offline label", () => {
      const content = getSyncBannerContent({
        label: "Could not reach the app sync API",
      });
      assert.equal(content.title, "Saved on this device");
      assert.equal(content.badge, "Offline");
      assert.equal(content.tone, "polite");
      assert.ok(content.copyPayload.includes("Problem: frontend can't reach the sync API endpoint (/api/state)."));
    });

    it("uses network classification for UI hints and database classification for copyPayload when both match", () => {
      const content = getSyncBannerContent({
        label: "Could not reach the app sync API (HTTP 429 Neon rate limit)",
      });
      assert.equal(content.title, "Saved on this device");
      assert.equal(content.badge, "Offline");
      assert.ok(content.copyPayload.includes("Problem: Neon Postgres sync failed."));
    });
  });
});
});

describe("driftMotion", () => {
test("desktop paints every frame", () => {
  assert.equal(shouldWriteDriftFrame(100, 90, 0), true);
});

test("television paints every frame too, so the belt is as smooth as desktop", () => {
  assert.equal(TV_DRIFT_FRAME_MS, 0);
  assert.equal(shouldWriteDriftFrame(26, 10, TV_DRIFT_FRAME_MS), true);
});

test("a capped interval still skips frames until it has elapsed", () => {
  assert.equal(shouldWriteDriftFrame(10, 0, 48), true);
  assert.equal(shouldWriteDriftFrame(40, 10, 48), false);
  assert.equal(shouldWriteDriftFrame(58, 10, 48), true);
});
});
