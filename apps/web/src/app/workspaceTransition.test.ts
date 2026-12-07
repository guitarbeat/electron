import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createWorkspaceTabVariants,
  getWorkspaceTabDirection,
  getWorkspaceTabKey,
} from "./workspaceTransition.ts";

describe("workspaceTransition", () => {
  it("normalizes shared library tabs to a single workspace key", () => {
    assert.equal(getWorkspaceTabKey("movies"), "movies");
    assert.equal(getWorkspaceTabKey("places"), "movies");
    assert.equal(getWorkspaceTabKey("messages"), "messages");
  });

  it("computes forward and backward horizontal slide directions from MAIN_TABS order", () => {
    assert.equal(getWorkspaceTabDirection("movies", "messages"), 1);
    assert.equal(getWorkspaceTabDirection("movies", "places"), 1);
    assert.equal(getWorkspaceTabDirection("messages", "movies"), -1);
    assert.equal(getWorkspaceTabDirection("messages", "places"), -1);
    assert.equal(getWorkspaceTabDirection("movies", "movies"), 1);
  });

  it("builds directional desktop and mobile slide variants", () => {
    const desktop = createWorkspaceTabVariants({
      reducedMotion: false,
      isMobile: false,
    });
    assert.deepEqual(desktop.enter(1), { opacity: 0, x: 56, scale: 0.985 });
    assert.deepEqual(desktop.enter(-1), { opacity: 0, x: -56, scale: 0.985 });
    assert.equal(desktop.center.x, 0);
    assert.equal(desktop.center.scale, 1);
    assert.equal(desktop.center.opacity, 1);
    assert.equal(desktop.exit(1).x, -40);
    assert.equal(desktop.exit(-1).x, 40);

    const mobile = createWorkspaceTabVariants({
      reducedMotion: false,
      isMobile: true,
    });
    assert.deepEqual(mobile.enter(1), { opacity: 0, x: 28, scale: 0.985 });
    assert.equal(mobile.exit(1).x, -20);
  });

  it("collapses horizontal travel and scale when reduced motion is preferred", () => {
    const reduced = createWorkspaceTabVariants({
      reducedMotion: true,
      isMobile: false,
    });
    assert.deepEqual(reduced.enter(1), { opacity: 0, x: 0, scale: 1 });
    assert.equal(reduced.center.x, 0);
    assert.equal(reduced.center.scale, 1);
    assert.equal(reduced.exit(-1).x, 0);
    assert.equal(reduced.exit(-1).scale, 1);
  });
});
