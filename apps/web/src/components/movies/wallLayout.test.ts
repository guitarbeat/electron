import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WALL_LAYOUT,
  applyWallLayoutToDriftMetrics,
  clampWallColumns,
  isCustomWallLayout,
  parseWallLayout,
} from "./wallLayout.ts";

describe("wallLayout preferences", () => {
  it("falls back cleanly to defaults for missing or invalid JSON", () => {
    assert.deepStrictEqual(parseWallLayout(null), DEFAULT_WALL_LAYOUT);
    assert.deepStrictEqual(parseWallLayout("not-json"), DEFAULT_WALL_LAYOUT);
    assert.deepStrictEqual(
      parseWallLayout(JSON.stringify({ density: "invalid", columns: 99, gap: "nope" })),
      DEFAULT_WALL_LAYOUT,
    );
  });

  it("parses valid saved wall layout settings", () => {
    const parsed = parseWallLayout(
      JSON.stringify({
        density: "compact",
        columns: 10,
        gap: "flush",
        corners: "sharp",
        captions: "always",
      }),
    );
    assert.deepStrictEqual(parsed, {
      density: "compact",
      columns: 10,
      gap: "flush",
      corners: "sharp",
      captions: "always",
    });
    assert.strictEqual(isCustomWallLayout(parsed), true);
    assert.strictEqual(isCustomWallLayout(DEFAULT_WALL_LAYOUT), false);
  });

  it("clamps custom columns per viewport class", () => {
    assert.strictEqual(clampWallColumns(10, { isMobile: true, isTv: false }), 5);
    assert.strictEqual(clampWallColumns(1, { isMobile: true, isTv: false }), 2);
    assert.strictEqual(clampWallColumns(12, { isMobile: false, isTv: true }), 8);
    assert.strictEqual(clampWallColumns(2, { isMobile: false, isTv: true }), 3);
    assert.strictEqual(clampWallColumns(9, { isMobile: false, isTv: false }), 9);
    assert.strictEqual(clampWallColumns(null, { isMobile: false, isTv: false }), null);
  });

  it("scales DriftWall metrics according to density, gap, and explicit columns", () => {
    const base = { tileWidth: 120, tileHeight: 180, gap: 16, dynamicColumns: 10 };
    const compact = applyWallLayoutToDriftMetrics(
      base,
      { ...DEFAULT_WALL_LAYOUT, density: "compact", gap: "flush" },
      1280,
      false,
    );
    const cinema = applyWallLayoutToDriftMetrics(
      base,
      { ...DEFAULT_WALL_LAYOUT, density: "cinema", gap: "airy" },
      1280,
      false,
    );
    assert.ok(compact.tileWidth < base.tileWidth);
    assert.strictEqual(compact.gap, 4);
    assert.ok(cinema.tileWidth > base.tileWidth);
    assert.strictEqual(cinema.gap, 26);
  });
});
