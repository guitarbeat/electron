import { readStoredString, writeStoredString } from "@/utils";

export type WallDensity = "compact" | "balanced" | "roomy" | "cinema";
export type WallGap = "flush" | "tight" | "normal" | "airy";
export type WallCorners = "sharp" | "rounded" | "soft";
export type WallCaptions = "hover" | "always" | "off";

export interface WallLayoutPreferences {
  density: WallDensity;
  /** Explicit columns per row override, or null for automatic responsive sizing via density preset. */
  columns: number | null;
  gap: WallGap;
  corners: WallCorners;
  captions: WallCaptions;
}

export const WALL_LAYOUT_STORAGE_KEY = "movies-wall-layout-v1";

export const DEFAULT_WALL_LAYOUT: WallLayoutPreferences = {
  density: "balanced",
  columns: null,
  gap: "normal",
  corners: "rounded",
  captions: "hover",
};

const VALID_DENSITIES = new Set<WallDensity>(["compact", "balanced", "roomy", "cinema"]);
const VALID_GAPS = new Set<WallGap>(["flush", "tight", "normal", "airy"]);
const VALID_CORNERS = new Set<WallCorners>(["sharp", "rounded", "soft"]);
const VALID_CAPTIONS = new Set<WallCaptions>(["hover", "always", "off"]);

export const WALL_DENSITY_OPTIONS: ReadonlyArray<{ value: WallDensity; label: string }> = [
  { value: "compact", label: "Compact" },
  { value: "balanced", label: "Balanced" },
  { value: "roomy", label: "Roomy" },
  { value: "cinema", label: "Cinema" },
];

export const WALL_GAP_OPTIONS: ReadonlyArray<{ value: WallGap; label: string }> = [
  { value: "flush", label: "Flush" },
  { value: "tight", label: "Tight" },
  { value: "normal", label: "Normal" },
  { value: "airy", label: "Airy" },
];

export const WALL_CORNER_OPTIONS: ReadonlyArray<{ value: WallCorners; label: string }> = [
  { value: "sharp", label: "Sharp" },
  { value: "rounded", label: "Rounded" },
  { value: "soft", label: "Soft" },
];

export const WALL_CAPTION_OPTIONS: ReadonlyArray<{ value: WallCaptions; label: string }> = [
  { value: "hover", label: "Hover" },
  { value: "always", label: "Always" },
  { value: "off", label: "Off" },
];

export function getWallColumnBounds(context: {
  isMobile: boolean;
  isTv: boolean;
}): { min: number; max: number; defaultEstimate: number } {
  if (context.isMobile) {
    return { min: 2, max: 5, defaultEstimate: 3 };
  }
  if (context.isTv) {
    return { min: 3, max: 8, defaultEstimate: 6 };
  }
  return { min: 2, max: 12, defaultEstimate: 8 };
}

export function clampWallColumns(
  columns: number | null,
  context: { isMobile: boolean; isTv: boolean },
): number | null {
  if (columns === null || !Number.isFinite(columns)) return null;
  const { min, max } = getWallColumnBounds(context);
  return Math.max(min, Math.min(max, Math.round(columns)));
}

export function isCustomWallLayout(prefs: WallLayoutPreferences): boolean {
  return (
    prefs.density !== DEFAULT_WALL_LAYOUT.density ||
    prefs.columns !== DEFAULT_WALL_LAYOUT.columns ||
    prefs.gap !== DEFAULT_WALL_LAYOUT.gap ||
    prefs.corners !== DEFAULT_WALL_LAYOUT.corners ||
    prefs.captions !== DEFAULT_WALL_LAYOUT.captions
  );
}

export function parseWallLayout(raw: string | null | undefined): WallLayoutPreferences {
  if (!raw) return DEFAULT_WALL_LAYOUT;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof WallLayoutPreferences, unknown>>;
    const density =
      typeof parsed.density === "string" && VALID_DENSITIES.has(parsed.density as WallDensity)
        ? (parsed.density as WallDensity)
        : DEFAULT_WALL_LAYOUT.density;
    const gap =
      typeof parsed.gap === "string" && VALID_GAPS.has(parsed.gap as WallGap)
        ? (parsed.gap as WallGap)
        : DEFAULT_WALL_LAYOUT.gap;
    const corners =
      typeof parsed.corners === "string" && VALID_CORNERS.has(parsed.corners as WallCorners)
        ? (parsed.corners as WallCorners)
        : DEFAULT_WALL_LAYOUT.corners;
    const captions =
      typeof parsed.captions === "string" && VALID_CAPTIONS.has(parsed.captions as WallCaptions)
        ? (parsed.captions as WallCaptions)
        : DEFAULT_WALL_LAYOUT.captions;
    const columns =
      typeof parsed.columns === "number" &&
      Number.isInteger(parsed.columns) &&
      parsed.columns >= 2 &&
      parsed.columns <= 12
        ? parsed.columns
        : null;
    return { density, columns, gap, corners, captions };
  } catch {
    return DEFAULT_WALL_LAYOUT;
  }
}

export function readStoredWallLayout(): WallLayoutPreferences {
  return parseWallLayout(readStoredString(WALL_LAYOUT_STORAGE_KEY));
}

export function writeStoredWallLayout(prefs: WallLayoutPreferences): void {
  writeStoredString(WALL_LAYOUT_STORAGE_KEY, JSON.stringify(prefs));
}

const DENSITY_TILE_SCALE: Record<WallDensity, number> = {
  compact: 0.78,
  balanced: 1,
  roomy: 1.32,
  cinema: 1.65,
};

const GAP_PX_MAP: Record<WallGap, number> = {
  flush: 4,
  tight: 10,
  normal: 16,
  airy: 26,
};

export function applyWallLayoutToDriftMetrics(
  base: { tileWidth: number; tileHeight: number; gap: number; dynamicColumns: number },
  prefs: WallLayoutPreferences,
  viewportWidth: number,
  isMobile: boolean,
): { tileWidth: number; tileHeight: number; gap: number; dynamicColumns: number } {
  const nextGap = isMobile ? Math.max(4, Math.round(GAP_PX_MAP[prefs.gap] * 0.78)) : GAP_PX_MAP[prefs.gap];
  if (prefs.columns !== null) {
    const cols = prefs.columns;
    const evenCols = cols % 2 === 0 ? cols : Math.max(2, cols + 1);
    const tileWidth = Math.max(76, Math.round((viewportWidth - nextGap * (cols + 1)) / cols));
    return {
      tileWidth,
      tileHeight: Math.round(tileWidth * 1.5),
      gap: nextGap,
      dynamicColumns: evenCols,
    };
  }
  const scale = DENSITY_TILE_SCALE[prefs.density];
  const tileWidth = Math.max(76, Math.round(base.tileWidth * scale));
  const tileHeight = Math.round(tileWidth * 1.5);
  const slotW = tileWidth + nextGap;
  const rawCols = Math.max(isMobile ? 2 : 4, Math.floor(viewportWidth / Math.max(1, slotW)));
  return {
    tileWidth,
    tileHeight,
    gap: nextGap,
    dynamicColumns: rawCols % 2 === 0 ? rawCols : rawCols + 1,
  };
}
