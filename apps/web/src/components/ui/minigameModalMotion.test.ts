import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createMinigameBackdropVariants,
  createMinigameModalVariants,
  crtScanlineSweepVariants,
} from "./minigameModalMotion.ts";

describe("minigameModalMotion", () => {
  it("produces crt-flicker opacity keyframes and scale-pop overshoot on desktop and mobile", () => {
    const desktop = createMinigameModalVariants({
      reducedMotion: false,
      isMobile: false,
    });

    assert.equal(desktop.hidden.scale, 0.86);
    assert.equal(desktop.hidden.y, 12);
    assert.ok(Array.isArray(desktop.visible.opacity));
    assert.equal(desktop.visible.opacity[0], 0);
    assert.equal(desktop.visible.opacity.at(-1), 1);
    // Flicker dip occurs mid-sequence before stabilizing at 1
    assert.ok(desktop.visible.opacity[2] < desktop.visible.opacity[1]);

    assert.ok(Array.isArray(desktop.visible.scale));
    assert.ok(desktop.visible.scale[1] > 1);
    assert.equal(desktop.visible.scale.at(-1), 1);

    const mobile = createMinigameModalVariants({
      reducedMotion: false,
      isMobile: true,
    });
    assert.equal(mobile.hidden.y, 24);
    assert.equal(mobile.exit.y, 18);
  });

  it("disables flicker and scale pop when reduced motion is active", () => {
    const reduced = createMinigameModalVariants({
      reducedMotion: true,
      isMobile: false,
    });

    assert.equal(reduced.hidden.scale, 1);
    assert.equal(reduced.hidden.y, 0);
    assert.equal(reduced.visible.opacity, 1);
    assert.equal(reduced.visible.scale, 1);
    assert.equal(reduced.exit.scale, 1);
    assert.equal(reduced.exit.y, 0);
  });

  it("configures backdrop fade and CRT scanline sweep variants", () => {
    const normalBackdrop = createMinigameBackdropVariants(false);
    const reducedBackdrop = createMinigameBackdropVariants(true);

    assert.equal(normalBackdrop.hidden.opacity, 0);
    assert.equal(normalBackdrop.visible.opacity, 1);
    assert.equal(reducedBackdrop.visible.transition.duration, 0.01);

    assert.equal(crtScanlineSweepVariants.hidden.y, "-110%");
    assert.equal(crtScanlineSweepVariants.visible.y, "120%");
    assert.equal(crtScanlineSweepVariants.visible.opacity.at(-1), 0);
  });
});
