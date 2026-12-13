import { describe, expect, it } from "vitest";
import {
  DEFAULT_WALL_LAYOUT,
  applyWallLayoutToDriftMetrics,
  clampWallColumns,
  isCustomWallLayout,
  parseWallLayout,
} from "./wallLayout";

describe("wallLayout preferences", () => {
  it("falls back cleanly to defaults for missing or invalid JSON", () => {
    expect(parseWallLayout(null)).toEqual(DEFAULT_WALL_LAYOUT);
    expect(parseWallLayout("not-json")).toEqual(DEFAULT_WALL_LAYOUT);
    expect(
      parseWallLayout(JSON.stringify({ density: "invalid", columns: 99, gap: "nope" })),
    ).toEqual(DEFAULT_WALL_LAYOUT);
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
    expect(parsed).toEqual({
      density: "compact",
      columns: 10,
      gap: "flush",
      corners: "sharp",
      captions: "always",
    });
    expect(isCustomWallLayout(parsed)).toBe(true);
    expect(isCustomWallLayout(DEFAULT_WALL_LAYOUT)).toBe(false);
  });

  it("clamps custom columns per viewport class", () => {
    expect(clampWallColumns(10, { isMobile: true, isTv: false })).toBe(5);
    expect(clampWallColumns(1, { isMobile: true, isTv: false })).toBe(2);
    expect(clampWallColumns(12, { isMobile: false, isTv: true })).toBe(8);
    expect(clampWallColumns(2, { isMobile: false, isTv: true })).toBe(3);
    expect(clampWallColumns(9, { isMobile: false, isTv: false })).toBe(9);
    expect(clampWallColumns(null, { isMobile: false, isTv: false })).toBeNull();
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
    expect(compact.tileWidth).toBeLessThan(base.tileWidth);
    expect(compact.gap).toBe(4);
    expect(cinema.tileWidth).toBeGreaterThan(base.tileWidth);
    expect(cinema.gap).toBe(26);
  });
});
