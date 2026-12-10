import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  playNotchAlignTick,
  playNotchMagneticSnap,
} from "@/services/notchTactileAudio";
import { playXmbCue, playXmbOpen, playXmbSelect } from "@/services/xmbAudio";
import { isMobileViewportDimensions } from "@/hooks/ui/useMediaQuery";
import { prefersReducedMotion } from "@/utils/browser";

/* ==========================================================================
   Declarative Notch Registry & Metadata
   ========================================================================== */

export type NotchEdge = "top" | "bottom";
export type NotchAlign = "left" | "center" | "right";
export type NotchHostLocation = "dock" | "corner";
export type NotchPanelOrigin = "games" | "picker" | "messages" | "add" | "filters";

export interface NotchDescriptor<Id extends string = string> {
  readonly id: Id;
  readonly edge: NotchEdge;
  readonly align: NotchAlign;
  readonly hostLocation: NotchHostLocation;
  readonly staggerIndex: number;
  readonly pulseOnMovieSelect: boolean;
  readonly defaultPanelOrigin?: NotchPanelOrigin;
}

/**
 * Single ordered source of truth for the interactive frame notches anchored along
 * the viewport border. Add, disable, or reorder notches here to update both the
 * difference-blended viewport frame cutouts and the command dock together.
 */
export const NOTCH_REGISTRY = [
  {
    id: "search",
    edge: "top",
    align: "left",
    hostLocation: "dock",
    staggerIndex: 0,
    pulseOnMovieSelect: true,
  },
  {
    id: "activities",
    edge: "top",
    align: "center",
    hostLocation: "dock",
    staggerIndex: 1,
    pulseOnMovieSelect: true,
    defaultPanelOrigin: "games",
  },
  {
    id: "add",
    edge: "top",
    align: "right",
    hostLocation: "dock",
    staggerIndex: 2,
    pulseOnMovieSelect: true,
    defaultPanelOrigin: "add",
  },
  {
    id: "settings",
    edge: "bottom",
    align: "left",
    hostLocation: "dock",
    staggerIndex: 3,
    pulseOnMovieSelect: true,
    defaultPanelOrigin: "filters",
  },
  {
    id: "profiles",
    edge: "bottom",
    align: "right",
    hostLocation: "corner",
    staggerIndex: 4,
    pulseOnMovieSelect: false,
  },
] as const satisfies readonly NotchDescriptor[];

export type NotchName = (typeof NOTCH_REGISTRY)[number]["id"];
export type NotchMetadata = NotchDescriptor<NotchName>;

/** Ordered list of all registered dynamic notch IDs. */
export const DYNAMIC_NOTCH_NAMES: readonly NotchName[] = NOTCH_REGISTRY.map(
  (entry) => entry.id,
);

/** Registered notches rendered inside the primary command dock bar. */
export const DOCK_NOTCH_REGISTRY: readonly NotchMetadata[] = NOTCH_REGISTRY.filter(
  (entry) => entry.hostLocation === "dock",
);

/** Fast lookup map from notch ID to its declarative registry descriptor. */
export const NOTCH_CONFIG: Readonly<Record<NotchName, NotchMetadata>> =
  Object.fromEntries(
    NOTCH_REGISTRY.map((entry) => [entry.id, entry]),
  ) as Record<NotchName, NotchMetadata>;

export type NotchAnchorId =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type NotchSurfaceEdge = "top" | "bottom" | "left" | "right" | "floating";

export interface NotchFreeCoords {
  /** Normalized horizontal coordinate inside the viewport frame (0 = left edge, 1 = right edge). */
  readonly x: number;
  /** Normalized vertical coordinate inside the viewport frame (0 = top edge, 1 = bottom edge). */
  readonly y: number;
  /** Border surface the notch touches, or "floating" when placed freely away from all 4 borders. */
  readonly surfaceEdge: NotchSurfaceEdge;
}

export interface NotchPosition {
  readonly edge: NotchEdge;
  readonly align: NotchAlign;
  readonly free?: NotchFreeCoords;
}

export type NotchPositionsMap = Record<NotchName, NotchPosition>;

export const NOTCH_ANCHOR_IDS: readonly NotchAnchorId[] = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;

export const NOTCH_ANCHORS: Readonly<Record<NotchAnchorId, NotchPosition>> = {
  "top-left": { edge: "top", align: "left" },
  "top-center": { edge: "top", align: "center" },
  "top-right": { edge: "top", align: "right" },
  "bottom-left": { edge: "bottom", align: "left" },
  "bottom-center": { edge: "bottom", align: "center" },
  "bottom-right": { edge: "bottom", align: "right" },
};

export const DEFAULT_NOTCH_POSITIONS: Readonly<NotchPositionsMap> =
  Object.fromEntries(
    NOTCH_REGISTRY.map((entry) => [
      entry.id,
      { edge: entry.edge, align: entry.align },
    ]),
  ) as NotchPositionsMap;

export const NOTCH_POSITIONS_STORAGE_KEY = "electra:notch-positions:v1";
export const NOTCH_GROUPS_STORAGE_KEY = "electra:notch-groups:v1";

/**
 * Ordered list of merged notch groups (each containing >= 2 notch IDs).
 * The first entry (`group[0]`) is the leader whose position anchors the entire group.
 */
export type NotchGroupsList = readonly (readonly NotchName[])[];

export interface NotchGroupMeta {
  /** Ordered members if merged (>= 2), or null when solo. */
  readonly members: readonly NotchName[] | null;
  /** Anchor owner for this notch (group[0] when merged, or the notch itself when solo). */
  readonly leader: NotchName;
  /** 0-based slot index inside the merged group (0 when solo). */
  readonly index: number;
  /** Whether this notch is currently fused with at least one other notch. */
  readonly isMerged: boolean;
  /** Whether this notch renders the unified `.dyn-notch--frame` surface. */
  readonly isLeader: boolean;
  /** Effective viewport anchor position shared by all members of the group. */
  readonly position: NotchPosition;
}

export function getNotchSlotRestWidthExpr(name: NotchName): string {
  switch (name) {
    case "search":
      return "var(--frame-search-rest-w, 4.85rem)";
    case "add":
      return "var(--frame-create-rest-w, 4.85rem)";
    case "settings":
      return "var(--frame-filter-width, 4.75rem)";
    case "activities":
      return "var(--frame-activities-width, 8.2rem)";
    case "profiles":
      return "var(--frame-account-width, 6.35rem)";
  }
}

function sumWidthExprs(names: readonly NotchName[]): string {
  if (names.length === 0) return "0px";
  if (names.length === 1) return getNotchSlotRestWidthExpr(names[0]);
  return `calc(${names.map(getNotchSlotRestWidthExpr).join(" + ")})`;
}

export function getNotchGroup(
  groups: NotchGroupsList,
  name: NotchName,
): readonly NotchName[] | null {
  for (const group of groups) {
    if (group.includes(name)) return group;
  }
  return null;
}

export function getNotchGroupMeta(
  groups: NotchGroupsList,
  positions: Readonly<NotchPositionsMap>,
  name: NotchName,
): NotchGroupMeta {
  const group = getNotchGroup(groups, name);
  if (!group || group.length < 2) {
    return {
      members: null,
      leader: name,
      index: 0,
      isMerged: false,
      isLeader: true,
      position: positions[name] ?? DEFAULT_NOTCH_POSITIONS[name],
    };
  }
  const leader = group[0];
  const index = group.indexOf(name);
  return {
    members: group,
    leader,
    index: index >= 0 ? index : 0,
    isMerged: true,
    isLeader: leader === name,
    position: positions[leader] ?? DEFAULT_NOTCH_POSITIONS[leader],
  };
}

export function mergeNotchesInGroups(
  groups: NotchGroupsList,
  dragged: NotchName,
  target: NotchName,
): {
  groups: NotchGroupsList;
  promoted?: { oldLeader: NotchName; newLeader: NotchName };
} {
  if (dragged === target) return { groups };

  const existingTargetGroup = getNotchGroup(groups, target);
  if (existingTargetGroup?.includes(dragged)) {
    return { groups };
  }

  let promoted: { oldLeader: NotchName; newLeader: NotchName } | undefined;
  const cleaned: NotchName[][] = [];
  for (const group of groups) {
    if (!group.includes(dragged)) {
      cleaned.push([...group]);
      continue;
    }
    const wasLeader = group[0] === dragged;
    const remaining = group.filter((id) => id !== dragged);
    if (wasLeader && remaining.length > 0) {
      promoted = { oldLeader: dragged, newLeader: remaining[0] };
    }
    if (remaining.length >= 2) {
      cleaned.push(remaining);
    }
  }

  const targetGroupIndex = cleaned.findIndex((g) => g.includes(target));
  if (targetGroupIndex >= 0) {
    cleaned[targetGroupIndex] = [...cleaned[targetGroupIndex], dragged];
  } else {
    cleaned.push([target, dragged]);
  }

  return { groups: cleaned, promoted };
}

export function unmergeNotchFromGroups(
  groups: NotchGroupsList,
  name: NotchName,
): {
  groups: NotchGroupsList;
  promoted?: { oldLeader: NotchName; newLeader: NotchName };
} {
  let promoted: { oldLeader: NotchName; newLeader: NotchName } | undefined;
  let changed = false;
  const next: NotchName[][] = [];

  for (const group of groups) {
    if (!group.includes(name)) {
      next.push([...group]);
      continue;
    }
    changed = true;
    const wasLeader = group[0] === name;
    const remaining = group.filter((id) => id !== name);
    if (wasLeader && remaining.length > 0) {
      promoted = { oldLeader: name, newLeader: remaining[0] };
    }
    if (remaining.length >= 2) {
      next.push(remaining);
    }
  }

  return changed ? { groups: next, promoted } : { groups };
}

export function loadStoredNotchGroups(): NotchGroupsList {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(NOTCH_GROUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<NotchName>();
    const valid: NotchName[][] = [];
    for (const item of parsed) {
      if (!Array.isArray(item)) continue;
      const members: NotchName[] = [];
      for (const id of item) {
        if (
          typeof id === "string" &&
          id in NOTCH_CONFIG &&
          !seen.has(id as NotchName)
        ) {
          seen.add(id as NotchName);
          members.push(id as NotchName);
        }
      }
      if (members.length >= 2) {
        valid.push(members);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveStoredNotchGroups(groups: NotchGroupsList): void {
  if (typeof window === "undefined") return;
  try {
    if (groups.length === 0) {
      window.localStorage.removeItem(NOTCH_GROUPS_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      NOTCH_GROUPS_STORAGE_KEY,
      JSON.stringify(groups),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getNotchMemberStyleVars(
  meta: NotchGroupMeta,
  name: NotchName,
): Record<string, string> | undefined {
  const freeVars = getNotchFreeStyleVars(meta.position);
  if (!meta.isMerged || !meta.members) {
    return freeVars;
  }
  const before = meta.members.slice(0, meta.index);
  const after = meta.members.slice(meta.index + 1);
  return {
    ...(freeVars ?? {}),
    "--notch-group-w": sumWidthExprs(meta.members),
    "--notch-member-w": getNotchSlotRestWidthExpr(name),
    "--notch-member-offset-left": sumWidthExprs(before),
    "--notch-member-offset-right": sumWidthExprs(after),
  };
}

/**
 * Panel-dock custom properties scoped with `--panel-notch-*` so setting them on
 * `.y2k-command-dock` never leaks `--notch-*` coordinates or offsets down into child notches.
 */
export function getNotchPanelStyleVars(
  meta: NotchGroupMeta,
): Record<string, string> | undefined {
  const vars: Record<string, string> = {};
  if (meta.position.free) {
    vars["--panel-notch-x"] = String(meta.position.free.x);
    vars["--panel-notch-y"] = String(meta.position.free.y);
  }
  if (meta.isMerged && meta.members) {
    vars["--panel-notch-group-w"] = sumWidthExprs(meta.members);
  }
  return Object.keys(vars).length > 0 ? vars : undefined;
}

export interface NotchCollisionViewport {
  vw: number;
  vh: number;
  remPx?: number;
}

interface IslandRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const DESKTOP_SLOT_WIDTH_REM: Record<NotchName, number> = {
  search: 4.85,
  add: 4.85,
  settings: 4.75,
  activities: 8.2,
  profiles: 6.35,
};

const MOBILE_SLOT_WIDTH_REM: Record<NotchName, number> = {
  search: 4.1,
  add: 4.1,
  settings: 4.1,
  activities: 4.1,
  profiles: 5.6,
};

const ISLAND_CLEARANCE_PX = 10;

function getDefaultCollisionViewport(): Required<NotchCollisionViewport> {
  const vw =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const vh =
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 768;
  let remPx = 16;
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const parsed = parseFloat(
      window.getComputedStyle(document.documentElement).fontSize,
    );
    if (Number.isFinite(parsed) && parsed > 0) {
      remPx = parsed;
    }
  }
  return { vw, vh, remPx };
}

function measureIslandRestRect(
  members: readonly NotchName[],
  position: NotchPosition,
  viewport: Required<NotchCollisionViewport>,
): IslandRect {
  const { vw, vh, remPx } = viewport;
  const isMobile = isMobileViewportDimensions(vw, vh);
  const frameLeft = isMobile ? 4 : 5;
  const frameRight = isMobile ? 4 : 5;
  const frameTop = isMobile ? 4 : 2;
  const frameBottom = isMobile ? 4 : 5;
  const innerW = Math.max(1, vw - frameLeft - frameRight);
  const innerH = Math.max(1, vh - frameTop - frameBottom);
  const widthsRem = isMobile ? MOBILE_SLOT_WIDTH_REM : DESKTOP_SLOT_WIDTH_REM;
  const rawWidthPx =
    members.reduce((sum, id) => sum + widthsRem[id], 0) * remPx;
  const width = Math.min(rawWidthPx, innerW);
  const height = (isMobile ? 3.15 : 3.55) * remPx;

  let top: number;
  let left: number;

  if (!position.free) {
    top = position.edge === "top" ? frameTop : vh - frameBottom - height;
    if (position.align === "left") {
      left = frameLeft;
    } else if (position.align === "right") {
      left = vw - frameRight - width;
    } else {
      left = Math.max(
        frameLeft,
        Math.min(vw - frameRight - width, (vw - width) / 2),
      );
    }
  } else {
    const x = position.free.x;
    const y = position.free.y;
    const spanY = Math.max(0, innerH - height);
    const spanX = Math.max(0, innerW - width);
    top =
      position.edge === "top"
        ? frameTop + y * spanY
        : vh - frameBottom - height - (1 - y) * spanY;
    if (position.align === "left") {
      left = Math.max(
        frameLeft,
        Math.min(Math.max(frameLeft, vw - frameRight - width), frameLeft + x * spanX),
      );
    } else if (position.align === "right") {
      const right = Math.max(
        frameRight,
        Math.min(
          Math.max(frameRight, vw - frameLeft - width),
          frameRight + (1 - x) * spanX,
        ),
      );
      left = vw - right - width;
    } else {
      const minCenter = frameLeft + width / 2;
      const maxCenter = Math.max(minCenter, vw - frameRight - width / 2);
      const center = Math.max(
        minCenter,
        Math.min(maxCenter, frameLeft + width / 2 + x * spanX),
      );
      left = center - width / 2;
    }
  }

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  };
}

function rectsOverlap(a: IslandRect, b: IslandRect): boolean {
  const epsilon = 0.5;
  return (
    a.left < b.right - epsilon &&
    a.right > b.left + epsilon &&
    a.top < b.bottom - epsilon &&
    a.bottom > b.top + epsilon
  );
}

/**
 * Ensures distinct notch islands (solo notches and merged groups) never overlap
 * on screen. Preserves `priorityLeader`'s exact anchor and slides colliding
 * neighbors to the nearest non-overlapping spot along the same edge (or opposite
 * edge if the edge is horizontally full).
 */
export function resolveNotchIslandCollisions(
  positions: Readonly<NotchPositionsMap>,
  groups: NotchGroupsList,
  priorityLeader?: NotchName,
  viewportOverride?: NotchCollisionViewport,
): NotchPositionsMap {
  const defaults = getDefaultCollisionViewport();
  const viewport: Required<NotchCollisionViewport> = {
    vw: viewportOverride?.vw ?? defaults.vw,
    vh: viewportOverride?.vh ?? defaults.vh,
    remPx: viewportOverride?.remPx ?? defaults.remPx,
  };

  const isMobile = isMobileViewportDimensions(viewport.vw, viewport.vh);
  const frameLeft = isMobile ? 4 : 5;
  const frameRight = isMobile ? 4 : 5;
  const frameTop = isMobile ? 4 : 2;
  const frameBottom = isMobile ? 4 : 5;
  const innerW = Math.max(1, viewport.vw - frameLeft - frameRight);
  const innerH = Math.max(1, viewport.vh - frameTop - frameBottom);

  interface Island {
    leader: NotchName;
    members: readonly NotchName[];
    position: NotchPosition;
    rect: IslandRect;
  }

  const seen = new Set<NotchName>();
  const islands: Island[] = [];

  for (const group of groups) {
    if (group.length < 2) continue;
    const leader = group[0];
    const position = positions[leader] ?? DEFAULT_NOTCH_POSITIONS[leader];
    group.forEach((id) => seen.add(id));
    islands.push({
      leader,
      members: group,
      position,
      rect: measureIslandRestRect(group, position, viewport),
    });
  }

  for (const name of DYNAMIC_NOTCH_NAMES) {
    if (seen.has(name)) continue;
    const position = positions[name] ?? DEFAULT_NOTCH_POSITIONS[name];
    islands.push({
      leader: name,
      members: [name],
      position,
      rect: measureIslandRestRect([name], position, viewport),
    });
  }

  // Fast exit when there are zero collisions
  let hasAnyCollision = false;
  for (let i = 0; i < islands.length && !hasAnyCollision; i += 1) {
    for (let j = i + 1; j < islands.length; j += 1) {
      if (rectsOverlap(islands[i].rect, islands[j].rect)) {
        hasAnyCollision = true;
        break;
      }
    }
  }
  if (!hasAnyCollision) {
    return positions as NotchPositionsMap;
  }

  // Place priorityLeader first, then larger merged groups, then remaining notches
  const ordered = [...islands].sort((a, b) => {
    if (priorityLeader) {
      if (a.leader === priorityLeader) return -1;
      if (b.leader === priorityLeader) return 1;
    }
    if (a.members.length !== b.members.length) {
      return b.members.length - a.members.length;
    }
    return 0;
  });

  const placed: IslandRect[] = [];
  let changed = false;
  const nextPositions: NotchPositionsMap = { ...positions };

  const fitsWithoutOverlap = (cand: IslandRect): boolean => {
    for (const existing of placed) {
      if (rectsOverlap(cand, existing)) return false;
    }
    return true;
  };

  for (const island of ordered) {
    if (fitsWithoutOverlap(island.rect)) {
      placed.push(island.rect);
      continue;
    }

    const { width, height } = island.rect;
    const minLeft = frameLeft;
    const maxLeft = Math.max(minLeft, viewport.vw - frameRight - width);
    const minTop = frameTop;
    const maxTop = Math.max(minTop, viewport.vh - frameBottom - height);
    const spanX = Math.max(1, maxLeft - minLeft);
    const spanY = Math.max(1, maxTop - minTop);

    const currentSurface = getNotchSurfaceEdge(island.position);
    const preferredTop = island.rect.top;
    const oppositeEdge: NotchSurfaceEdge =
      island.position.edge === "top" ? "bottom" : "top";
    const oppositeTop = oppositeEdge === "top" ? minTop : maxTop;

    const findBestXOnRow = (rowTop: number): number | null => {
      const candidates = new Set<number>([
        minLeft,
        maxLeft,
        Math.max(minLeft, Math.min(maxLeft, (viewport.vw - width) / 2)),
        Math.max(minLeft, Math.min(maxLeft, island.rect.left)),
      ]);
      for (const existing of placed) {
        const verticallyNear =
          rowTop < existing.bottom + 1 && rowTop + height > existing.top - 1;
        if (!verticallyNear) continue;
        const leftOf = existing.left - ISLAND_CLEARANCE_PX - width;
        const rightOf = existing.right + ISLAND_CLEARANCE_PX;
        if (leftOf >= minLeft - 0.5 && leftOf <= maxLeft + 0.5) {
          candidates.add(Math.max(minLeft, Math.min(maxLeft, leftOf)));
        }
        if (rightOf >= minLeft - 0.5 && rightOf <= maxLeft + 0.5) {
          candidates.add(Math.max(minLeft, Math.min(maxLeft, rightOf)));
        }
      }

      let bestX: number | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const candLeft of candidates) {
        const candRect: IslandRect = {
          left: candLeft,
          top: rowTop,
          right: candLeft + width,
          bottom: rowTop + height,
          width,
          height,
        };
        if (!fitsWithoutOverlap(candRect)) continue;
        const dist = Math.abs(candLeft - island.rect.left);
        if (dist < bestDist) {
          bestDist = dist;
          bestX = candLeft;
        }
      }
      return bestX;
    };

    let chosenLeft: number | null = findBestXOnRow(preferredTop);
    let chosenTop = preferredTop;
    let chosenSurface: NotchSurfaceEdge = currentSurface;

    // For floating or side-docked islands, also try shifting vertically clear of obstacles
    if (
      chosenLeft === null &&
      currentSurface !== "top" &&
      currentSurface !== "bottom"
    ) {
      const yCandidates: number[] = [];
      for (const existing of placed) {
        const below = existing.bottom + ISLAND_CLEARANCE_PX;
        const above = existing.top - ISLAND_CLEARANCE_PX - height;
        if (below <= maxTop) yCandidates.push(below);
        if (above >= minTop) yCandidates.push(above);
      }
      yCandidates.sort(
        (a, b) => Math.abs(a - preferredTop) - Math.abs(b - preferredTop),
      );
      for (const candTop of yCandidates) {
        const xHit = findBestXOnRow(candTop);
        if (xHit !== null) {
          chosenLeft = xHit;
          chosenTop = candTop;
          chosenSurface =
            candTop <= minTop + 2
              ? "top"
              : candTop >= maxTop - 2
                ? "bottom"
                : currentSurface;
          break;
        }
      }
    }

    // Fall back to the opposite horizontal edge when the current edge is horizontally saturated
    if (chosenLeft === null) {
      const oppX = findBestXOnRow(oppositeTop);
      if (oppX !== null) {
        chosenLeft = oppX;
        chosenTop = oppositeTop;
        chosenSurface = oppositeEdge;
      }
    }

    if (chosenLeft !== null) {
      const normX =
        innerW <= width
          ? 0.5
          : Math.max(0, Math.min(1, (chosenLeft - minLeft) / spanX));
      const normY =
        chosenSurface === "top"
          ? 0
          : chosenSurface === "bottom"
            ? 1
            : innerH <= height
              ? 0.5
              : Math.max(0, Math.min(1, (chosenTop - minTop) / spanY));
      const resolvedPos = buildFreeNotchPosition(normX, normY, chosenSurface);
      nextPositions[island.leader] = resolvedPos;
      changed = true;
      placed.push(measureIslandRestRect(island.members, resolvedPos, viewport));
    } else {
      placed.push(island.rect);
    }
  }

  return changed ? nextPositions : (positions as NotchPositionsMap);
}


const VALID_SURFACE_EDGES: ReadonlySet<string> = new Set([
  "top",
  "bottom",
  "left",
  "right",
  "floating",
]);

function clampNormalizedCoord(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
}

export function buildFreeNotchPosition(
  x: number,
  y: number,
  surfaceEdge: NotchSurfaceEdge,
): NotchPosition {
  const clampedX = clampNormalizedCoord(x);
  const clampedY = clampNormalizedCoord(y);
  const edge: NotchEdge =
    surfaceEdge === "top"
      ? "top"
      : surfaceEdge === "bottom"
        ? "bottom"
        : clampedY <= 0.5
          ? "top"
          : "bottom";
  const align: NotchAlign =
    surfaceEdge === "left"
      ? "left"
      : surfaceEdge === "right"
        ? "right"
        : clampedX < 0.33
          ? "left"
          : clampedX > 0.67
            ? "right"
            : "center";

  return {
    edge,
    align,
    free: {
      x: clampedX,
      y: clampedY,
      surfaceEdge,
    },
  };
}

export function getNotchSurfaceEdge(pos: NotchPosition): NotchSurfaceEdge {
  return pos.free ? pos.free.surfaceEdge : pos.edge;
}

export function getNotchFilletAlign(pos: NotchPosition): NotchAlign {
  if (!pos.free) return pos.align;
  if (pos.free.x <= 0.001) return "left";
  if (pos.free.x >= 0.999) return "right";
  return "center";
}

export function getNotchFreeStyleVars(
  pos: NotchPosition,
): Record<string, string> | undefined {
  if (!pos.free) return undefined;
  return {
    "--notch-x": String(pos.free.x),
    "--notch-y": String(pos.free.y),
  };
}

export function toNotchAnchorId(pos: NotchPosition): NotchAnchorId {
  return `${pos.edge}-${pos.align}` as NotchAnchorId;
}

export function resolveNearestNotchAnchor(
  clientX: number,
  clientY: number,
): NotchAnchorId {
  const vw =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const vh =
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 768;

  const edge: NotchEdge = clientY < vh / 2 ? "top" : "bottom";
  const align: NotchAlign =
    clientX < vw / 3 ? "left" : clientX > (vw * 2) / 3 ? "right" : "center";
  return `${edge}-${align}` as NotchAnchorId;
}

export function areNotchPositionsCustom(
  positions: Readonly<NotchPositionsMap>,
): boolean {
  return DYNAMIC_NOTCH_NAMES.some(
    (name) =>
      Boolean(positions[name].free) ||
      toNotchAnchorId(positions[name]) !==
        toNotchAnchorId(DEFAULT_NOTCH_POSITIONS[name]),
  );
}

export function loadStoredNotchPositions(): NotchPositionsMap {
  const fallback: NotchPositionsMap = { ...DEFAULT_NOTCH_POSITIONS };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(NOTCH_POSITIONS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return fallback;

    const next: Partial<NotchPositionsMap> = {};
    const claimed = new Set<NotchAnchorId>();

    for (const name of DYNAMIC_NOTCH_NAMES) {
      const value = parsed[name];
      if (typeof value === "string" && value in NOTCH_ANCHORS) {
        const anchorId = value as NotchAnchorId;
        if (!claimed.has(anchorId)) {
          claimed.add(anchorId);
          next[name] = NOTCH_ANCHORS[anchorId];
        }
      } else if (value && typeof value === "object") {
        const record = value as Record<string, unknown>;
        const x = typeof record.x === "number" ? record.x : Number.NaN;
        const y = typeof record.y === "number" ? record.y : Number.NaN;
        const surfaceEdge =
          typeof record.surfaceEdge === "string" &&
          VALID_SURFACE_EDGES.has(record.surfaceEdge)
            ? (record.surfaceEdge as NotchSurfaceEdge)
            : "floating";
        if (Number.isFinite(x) && Number.isFinite(y)) {
          next[name] = buildFreeNotchPosition(x, y, surfaceEdge);
        }
      }
    }

    // Fill any missing or colliding docked notches with their default or first open anchor
    for (const name of DYNAMIC_NOTCH_NAMES) {
      if (next[name]) continue;
      const defaultAnchor = toNotchAnchorId(DEFAULT_NOTCH_POSITIONS[name]);
      if (!claimed.has(defaultAnchor)) {
        claimed.add(defaultAnchor);
        next[name] = DEFAULT_NOTCH_POSITIONS[name];
      } else {
        const openAnchor = NOTCH_ANCHOR_IDS.find((id) => !claimed.has(id));
        if (openAnchor) {
          claimed.add(openAnchor);
          next[name] = NOTCH_ANCHORS[openAnchor];
        }
      }
    }

    return next as NotchPositionsMap;
  } catch {
    return fallback;
  }
}

export function saveStoredNotchPositions(
  positions: Readonly<NotchPositionsMap>,
): void {
  if (typeof window === "undefined") return;
  try {
    if (!areNotchPositionsCustom(positions)) {
      window.localStorage.removeItem(NOTCH_POSITIONS_STORAGE_KEY);
      return;
    }
    const serialized: Record<
      string,
      NotchAnchorId | { x: number; y: number; surfaceEdge: NotchSurfaceEdge }
    > = {};
    for (const name of DYNAMIC_NOTCH_NAMES) {
      const pos = positions[name];
      if (pos.free) {
        serialized[name] = {
          x: pos.free.x,
          y: pos.free.y,
          surfaceEdge: pos.free.surfaceEdge,
        };
      } else {
        serialized[name] = toNotchAnchorId(pos);
      }
    }
    window.localStorage.setItem(
      NOTCH_POSITIONS_STORAGE_KEY,
      JSON.stringify(serialized),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/* ==========================================================================
   Typed Notch Event Bus
   ========================================================================== */

export const NOTCH_EVENTS = {
  expand: "dynamic-notch:expand",
  collapseAll: "dynamic-notch:collapse-all",
  tabChange: "dynamic-notch:tab-change",
  openSettings: "dynamic-notch:open-settings",
  toggleSettings: "dynamic-notch:toggle-settings",
  movieSelected: "workspace:movie-selected",
} as const;

export interface NotchTabChangeDetail {
  notch: NotchName;
  tab?: string;
  direction?: 1 | -1;
}

function dispatchNotchEvent<T>(type: string, detail?: T): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    detail === undefined ? new CustomEvent(type) : new CustomEvent<T>(type, { detail }),
  );
}

/** Broadcasts that `name` is expanding so every other expanded notch collapses. */
export function announceNotchExpand(name: NotchName): void {
  dispatchNotchEvent<NotchName>(NOTCH_EVENTS.expand, name);
}

/** Collapses whichever notch is currently expanded (e.g. scrim click or Escape). */
export function collapseAllNotches(): void {
  if (typeof window === "undefined") return;
  playXmbCue("cancel");
  dispatchNotchEvent(NOTCH_EVENTS.collapseAll);
}

/** Notifies listeners that an inner notch tab changed (e.g. Settings or Activities). */
export function announceNotchTabChange(detail: NotchTabChangeDetail): void {
  dispatchNotchEvent<NotchTabChangeDetail>(NOTCH_EVENTS.tabChange, detail);
}

/** Opens the bottom-left Settings & Filters notch programmatically. */
export function openSettingsNotch(): void {
  dispatchNotchEvent(NOTCH_EVENTS.openSettings);
}

/** Toggles the bottom-left Settings & Filters notch programmatically. */
export function toggleSettingsNotch(): void {
  dispatchNotchEvent(NOTCH_EVENTS.toggleSettings);
}

/* ==========================================================================
   Frame Notch Synchronization Helpers
   ========================================================================== */

function resolveFrameNotch(host: HTMLElement | null): HTMLElement | null {
  if (!host || typeof document === "undefined") return null;
  const notchName =
    host.dataset.notch ??
    host.dataset.notchSlot ??
    host.querySelector<HTMLElement>("[data-notch]")?.dataset.notch;
  if (!notchName) return null;
  return document.querySelector<HTMLElement>(
    `.viewport-frame .dyn-notch[data-notch="${notchName}"]`,
  );
}

function withNotchTargets(
  host: HTMLElement | null,
  apply: (target: HTMLElement) => void,
): void {
  if (!host) return;
  apply(host);
  const frameNotch = resolveFrameNotch(host);
  if (frameNotch) apply(frameNotch);
}

/* ==========================================================================
   Element Height Observation Utility
   ========================================================================== */

export interface ObserveHeightOptions {
  /** Also watch child DOM mutations (useful for portal targets). */
  observeMutations?: boolean;
  /** Custom measurement function; defaults to `Math.ceil(el.getBoundingClientRect().height)`. */
  measure?: (element: HTMLElement) => number;
}

/**
 * Observes rendered height changes of an element and reports updates via `onHeight`.
 * Returns a cleanup function that disconnects all observers.
 */
export function observeElementHeight(
  element: HTMLElement,
  onHeight: (heightPx: number) => void,
  options: ObserveHeightOptions = {},
): () => void {
  const measureHeight =
    options.measure ?? ((el: HTMLElement) => Math.ceil(el.getBoundingClientRect().height));

  const publish = () => {
    onHeight(measureHeight(element));
  };

  publish();

  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(publish) : null;
  resizeObserver?.observe(element);

  let mutationObserver: MutationObserver | null = null;
  if (options.observeMutations && typeof MutationObserver !== "undefined") {
    mutationObserver = new MutationObserver(() => {
      publish();
      const child = element.firstElementChild;
      if (child && resizeObserver) resizeObserver.observe(child);
    });
    mutationObserver.observe(element, { childList: true, subtree: true });
  }

  return () => {
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
  };
}

/* ==========================================================================
   Core Notch Interaction Hooks
   ========================================================================== */

/**
 * Enforces exclusive notch expansion. While `open` is true, announces this notch as
 * active and collapses it whenever another notch expands or `collapseAllNotches()` fires.
 */
export function useExclusiveNotch(
  name: NotchName,
  open: boolean,
  collapse: () => void,
): void {
  const collapseRef = useRef(collapse);
  collapseRef.current = collapse;

  useEffect(() => {
    if (!open) return;
    playXmbOpen();
    announceNotchExpand(name);

    const onExpand = (event: Event) => {
      if ((event as CustomEvent<NotchName>).detail !== name) {
        collapseRef.current();
      }
    };

    const onCollapseAll = () => {
      collapseRef.current();
    };

    window.addEventListener(NOTCH_EVENTS.expand, onExpand);
    window.addEventListener(NOTCH_EVENTS.collapseAll, onCollapseAll);

    return () => {
      window.removeEventListener(NOTCH_EVENTS.expand, onExpand);
      window.removeEventListener(NOTCH_EVENTS.collapseAll, onCollapseAll);
    };
  }, [name, open]);
}

/**
 * Subscribes to Settings notch open/toggle commands.
 */
export function useSettingsNotchCommands(
  onOpen: () => void,
  onToggle: () => void,
): void {
  const openRef = useRef(onOpen);
  const toggleRef = useRef(onToggle);
  openRef.current = onOpen;
  toggleRef.current = onToggle;

  useEffect(() => {
    const handleOpen = () => openRef.current();
    const handleToggle = () => toggleRef.current();
    window.addEventListener(NOTCH_EVENTS.openSettings, handleOpen);
    window.addEventListener(NOTCH_EVENTS.toggleSettings, handleToggle);
    return () => {
      window.removeEventListener(NOTCH_EVENTS.openSettings, handleOpen);
      window.removeEventListener(NOTCH_EVENTS.toggleSettings, handleToggle);
    };
  }, []);
}

export interface NotchDismissOptions {
  /** Whether dismissal listeners are active. */
  isOpen: boolean;
  /** Callback executed on outside click or Escape key. */
  onDismiss: () => void;
  /** Container refs whose descendants should NOT trigger outside dismissal. */
  insideRefs?: ReadonlyArray<RefObject<HTMLElement | null>>;
  /** Pause dismissal while a higher-priority modal is open. */
  disabled?: boolean;
  /** Whether clicking outside `insideRefs` dismisses (default: true). */
  dismissOnOutsidePointer?: boolean;
  /** Whether pressing Escape dismisses (default: true). */
  dismissOnEscape?: boolean;
  /** Call `event.preventDefault()` on Escape (default: false). */
  preventEscapeDefault?: boolean;
}

/**
 * Unified outside-pointerdown and Escape dismissal hook for expanded notch panels.
 */
export function useNotchDismiss({
  isOpen,
  onDismiss,
  insideRefs,
  disabled = false,
  dismissOnOutsidePointer = true,
  dismissOnEscape = true,
  preventEscapeDefault = false,
}: NotchDismissOptions): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const insideRefsRef = useRef(insideRefs);
  insideRefsRef.current = insideRefs;

  useEffect(() => {
    if (!isOpen || disabled) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const refs = insideRefsRef.current ?? [];
      if (refs.some((ref) => ref.current?.contains(target))) return;
      onDismissRef.current();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (preventEscapeDefault) event.preventDefault();
      onDismissRef.current();
    };

    if (dismissOnOutsidePointer) {
      document.addEventListener("pointerdown", handlePointerDown);
    }
    if (dismissOnEscape) {
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      if (dismissOnOutsidePointer) {
        document.removeEventListener("pointerdown", handlePointerDown);
      }
      if (dismissOnEscape) {
        document.removeEventListener("keydown", handleKeyDown);
      }
    };
  }, [
    disabled,
    dismissOnEscape,
    dismissOnOutsidePointer,
    isOpen,
    preventEscapeDefault,
  ]);
}

/**
 * Measures the rendered height of a panel element and publishes it as a CSS
 * custom property on `document.documentElement` so notch bodies size around content.
 */
export function useNotchContentHeight(
  ref: RefObject<HTMLElement | null>,
  variable: string,
  active: boolean,
): void {
  useLayoutEffect(() => {
    const element = ref.current;
    const root = document.documentElement;

    if (!active || !element) {
      root.style.setProperty(variable, "0px");
      return;
    }

    return observeElementHeight(element, (height) => {
      root.style.setProperty(variable, `${height}px`);
    });
  }, [ref, variable, active]);
}

/**
 * Adds tactile magnetic cursor physics (`--dyn-pull-x`, `--dyn-pull-y`) and press
 * compression (`--dyn-press`) to a notch element and its frame notch counterpart.
 */
export function useNotchMagneticPhysics(hostRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof window === "undefined") return;
    if (prefersReducedMotion()) return;

    const setVar = (name: string, value: string) => {
      withNotchTargets(el, (target) => target.style.setProperty(name, value));
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (el.hasAttribute("data-repositioning")) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = Math.max(-1, Math.min(1, (event.clientX - cx) / (rect.width * 0.6)));
      const ny = Math.max(-1, Math.min(1, (event.clientY - cy) / (rect.height * 0.6)));
      setVar("--dyn-pull-x", `${(nx * 5).toFixed(2)}px`);
      setVar("--dyn-pull-y", `${(ny * 4).toFixed(2)}px`);
    };

    const handlePointerDown = () => setVar("--dyn-press", "1");
    const resetPress = () => setVar("--dyn-press", "0");
    const handlePointerLeave = () => {
      setVar("--dyn-pull-x", "0px");
      setVar("--dyn-pull-y", "0px");
      setVar("--dyn-press", "0");
    };

    el.addEventListener("pointermove", handlePointerMove, { passive: true });
    el.addEventListener("pointerdown", handlePointerDown, { passive: true });
    el.addEventListener("pointerup", resetPress, { passive: true });
    el.addEventListener("pointercancel", handlePointerLeave, { passive: true });
    el.addEventListener("pointerleave", handlePointerLeave, { passive: true });

    return () => {
      el.removeEventListener("pointermove", handlePointerMove);
      el.removeEventListener("pointerdown", handlePointerDown);
      el.removeEventListener("pointerup", resetPress);
      el.removeEventListener("pointercancel", handlePointerLeave);
      el.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, [hostRef]);
}

export interface NotchGripOptions {
  /** Edge orientation of the notch ("top" or "bottom"). */
  edge: NotchEdge;
  /** Horizontal alignment of the notch ("left", "center", or "right"). */
  align?: NotchAlign;
  /** Current expansion state. */
  isOpen: boolean;
  /** Callback fired when drag or click triggers notch expansion. */
  onOpen: () => void;
  /** Callback fired when drag or click triggers notch collapse. */
  onClose: () => void;
  /** Ref to the host container element. */
  hostRef?: RefObject<HTMLElement | null>;
}

const DRAG_ACTIVATION_PX = 5;
const HOST_DRAG_ACTIVATION_PX = 10;
const DRAG_COMMIT_PX = 24;

function getViewportDragLimits(): {
  minH: number;
  maxH: number;
  minW: number;
  maxW: number;
} {
  const vw =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const vh =
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 768;

  return {
    minH: -Math.round(Math.max(48, Math.min(84, vh * 0.14))),
    maxH: Math.round(Math.max(72, Math.min(140, vh * 0.22))),
    minW: -Math.round(Math.max(56, Math.min(110, vw * 0.2))),
    maxW: Math.round(Math.max(84, Math.min(200, vw * 0.34))),
  };
}

function computeNotchDragDeltas(
  edge: NotchEdge,
  align: NotchAlign,
  rawDx: number,
  rawDy: number,
  isOpen: boolean,
): { inwardX: number; inwardY: number; dragW: number; dragH: number } {
  const inwardY = edge === "top" ? rawDy : -rawDy;
  const inwardX =
    align === "left"
      ? rawDx
      : align === "right"
        ? -rawDx
        : isOpen
          ? Math.min(0, inwardY * 0.5)
          : Math.abs(rawDx);

  const limits = getViewportDragLimits();
  const dragH = Math.max(limits.minH, Math.min(limits.maxH, inwardY));
  const dragW = Math.max(limits.minW, Math.min(limits.maxW, inwardX));
  return { inwardX, inwardY, dragW, dragH };
}

function shouldCommitNotchDrag(
  align: NotchAlign,
  isOpen: boolean,
  inwardX: number,
  inwardY: number,
): "open" | "close" | null {
  if (!isOpen) {
    if (inwardY >= DRAG_COMMIT_PX) return "open";
    if (align !== "center") {
      if (inwardX >= DRAG_COMMIT_PX) return "open";
      if (
        inwardX > 0 &&
        inwardY > 0 &&
        Math.hypot(inwardX, inwardY) >= DRAG_COMMIT_PX
      ) {
        return "open";
      }
    } else if (inwardX >= DRAG_COMMIT_PX * 1.25) {
      return "open";
    }
    return null;
  }

  if (inwardY <= -DRAG_COMMIT_PX) return "close";
  if (align !== "center" && inwardX <= -DRAG_COMMIT_PX) return "close";
  if (
    align !== "center" &&
    inwardX < 0 &&
    inwardY < 0 &&
    Math.hypot(inwardX, inwardY) >= DRAG_COMMIT_PX
  ) {
    return "close";
  }
  return null;
}

function applyNotchDragStyle(
  host: HTMLElement,
  dragW: number,
  dragH: number,
): void {
  const pxW = `${Math.round(dragW)}px`;
  const pxH = `${Math.round(dragH)}px`;
  withNotchTargets(host, (target) => {
    target.setAttribute("data-dragging", "true");
    target.style.setProperty("--dyn-drag-w", pxW);
    target.style.setProperty("--dyn-drag-h", pxH);
  });
}

function resetNotchDragStyle(host: HTMLElement | null): void {
  withNotchTargets(host, (target) => {
    target.style.removeProperty("--dyn-drag-w");
    target.style.removeProperty("--dyn-drag-h");
    target.removeAttribute("data-dragging");
  });
}

/**
 * Provides pointer event handlers for `.dyn-notch__grip` handles, supporting both
 * click-to-toggle and live 2D (horizontal, vertical, and diagonal) drag-to-expand/collapse
 * across all viewport sizes and aspect ratios.
 */
export function useNotchGripDrag({
  edge,
  align = "center",
  isOpen,
  onOpen,
  onClose,
  hostRef,
}: NotchGripOptions) {
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    inwardX: number;
    inwardY: number;
  } | null>(null);
  const justDraggedRef = useRef(false);

  const clearDragStyle = useCallback(() => {
    resetNotchDragStyle(hostRef?.current ?? null);
  }, [hostRef]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation();
    justDraggedRef.current = false;
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      inwardX: 0,
      inwardY: 0,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in tests may not implement setPointerCapture
    }
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      const rawDx = event.clientX - state.startX;
      const rawDy = event.clientY - state.startY;
      const { inwardX, inwardY, dragW, dragH } = computeNotchDragDeltas(
        edge,
        align,
        rawDx,
        rawDy,
        isOpen,
      );

      if (Math.hypot(rawDx, rawDy) > DRAG_ACTIVATION_PX) {
        state.moved = true;
      }
      state.inwardX = inwardX;
      state.inwardY = inwardY;

      if (hostRef?.current && state.moved) {
        applyNotchDragStyle(hostRef.current, dragW, dragH);
      }
    },
    [align, edge, hostRef, isOpen],
  );

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      dragStateRef.current = null;
      clearDragStyle();

      try {
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore capture release errors
      }

      if (!state.moved) return;
      justDraggedRef.current = true;
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 250);
      }
      event.preventDefault();
      event.stopPropagation();

      const action = shouldCommitNotchDrag(
        align,
        isOpen,
        state.inwardX,
        state.inwardY,
      );
      if (action === "open") {
        playXmbSelect();
        onOpen();
      } else if (action === "close") {
        playXmbCue("cancel");
        onClose();
      }
    },
    [align, clearDragStyle, isOpen, onClose, onOpen],
  );

  const onPointerCancel = useCallback(() => {
    dragStateRef.current = null;
    clearDragStyle();
  }, [clearDragStyle]);

  const onClick = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      event.stopPropagation();
      if (justDraggedRef.current && event.detail > 0) {
        justDraggedRef.current = false;
        return;
      }
      justDraggedRef.current = false;
      if (isOpen) {
        playXmbCue("cancel");
        onClose();
      } else {
        playXmbSelect();
        onOpen();
      }
    },
    [isOpen, onClose, onOpen],
  );

  return useMemo(
    () => ({
      onClick,
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel,
    }),
    [finishDrag, onClick, onPointerCancel, onPointerDown, onPointerMove],
  );
}

/**
 * Enables direct touch/pointer 2D drag-to-extend anywhere on a notch host container
 * (without interfering with normal taps, text inputs, or scrolling inside open panels).
 */
export function useNotchHostDrag({
  edge,
  align = "center",
  isOpen,
  onOpen,
  onClose,
  hostRef,
}: NotchGripOptions): void {
  const callbacksRef = useRef({ isOpen, onOpen, onClose });
  callbacksRef.current = { isOpen, onOpen, onClose };

  useEffect(() => {
    const el = hostRef?.current;
    if (!el || typeof window === "undefined") return;

    let active: {
      pointerId: number;
      startX: number;
      startY: number;
      moved: boolean;
      inwardX: number;
      inwardY: number;
    } | null = null;

    const handlePointerMove = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const rawDx = event.clientX - active.startX;
      const rawDy = event.clientY - active.startY;
      const { inwardX, inwardY, dragW, dragH } = computeNotchDragDeltas(
        edge,
        align,
        rawDx,
        rawDy,
        callbacksRef.current.isOpen,
      );

      if (!active.moved && Math.hypot(rawDx, rawDy) > HOST_DRAG_ACTIVATION_PX) {
        active.moved = true;
      }
      active.inwardX = inwardX;
      active.inwardY = inwardY;

      if (active.moved) {
        applyNotchDragStyle(el, dragW, dragH);
      }
    };

    const stopTracking = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const finished = active;
      active = null;
      stopTracking();
      resetNotchDragStyle(el);

      if (!finished.moved) return;

      // Suppress the trailing pointer-generated click fired on pointer release after dragging
      const suppressClick = (clickEvent: MouseEvent) => {
        if (clickEvent.detail <= 0) return;
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      el.addEventListener("click", suppressClick, { capture: true, once: true });
      window.setTimeout(() => {
        el.removeEventListener("click", suppressClick, { capture: true });
      }, 250);

      const { isOpen: currentlyOpen, onOpen: open, onClose: close } =
        callbacksRef.current;
      const action = shouldCommitNotchDrag(
        align,
        currentlyOpen,
        finished.inwardX,
        finished.inwardY,
      );
      if (action === "open") {
        playXmbSelect();
        open();
      } else if (action === "close") {
        playXmbCue("cancel");
        close();
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      active = null;
      stopTracking();
      resetNotchDragStyle(el);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target as Element | null;
      if (
        target?.closest(
          ".dyn-notch__grip, input, textarea, select, [contenteditable='true'], [data-notch-panel]",
        )
      ) {
        return;
      }
      active = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        inwardX: 0,
        inwardY: 0,
      };
      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerCancel);
    };

    el.addEventListener("pointerdown", handlePointerDown);
    return () => {
      el.removeEventListener("pointerdown", handlePointerDown);
      stopTracking();
      resetNotchDragStyle(el);
    };
  }, [align, edge, hostRef]);
}

export interface NotchRectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NotchMergeProximity {
  target: NotchName;
  /** Continuous 0..1 closeness within the morph approach field (1 when inside lock zone). */
  closeness: number;
  /** True when close enough that releasing merges the two notches together. */
  locked: boolean;
  /** Side of the target the dragged notch is approaching from. */
  side: "before" | "after";
  /** True when dragged and target vertical centers align within the snap tolerance. */
  alignedY: boolean;
  /** Rounded edge-to-edge pixel gap between the dragged notch and target island. */
  edgeDistance: number;
  /** Shared horizontal seam X coordinate where the two notches will join. */
  seamX: number;
  /** Bounding box of the target notch (or union bounding box of a merged target island). */
  targetRect: NotchRectSnapshot;
  /** Live bounding box of the dragged notch. */
  draggedRect: NotchRectSnapshot;
  /** Predicted landing bay flush beside targetRect on the approaching side. */
  snapRect: NotchRectSnapshot;
}

export interface NotchRepositionOptions {
  /** Notch ID being dragged anywhere across the viewport. */
  name: NotchName;
  /** Repositioning is enabled while the notch is collapsed. */
  isOpen: boolean;
  /** Current anchor ID of this notch. */
  currentAnchor: NotchAnchorId;
  /** Members of this notch's current merged group, if any. */
  groupMembers?: readonly NotchName[] | null;
  /** Ref to the host container element. */
  hostRef: RefObject<HTMLElement | null>;
  /** Called when drag starts, updates hovered anchor / merge target / proximity morph, or ends. */
  onDragStateChange: (
    state: {
      notch: NotchName;
      hoverAnchor: NotchAnchorId;
      mergeTarget: NotchName | null;
      mergeApproach: NotchMergeProximity | null;
    } | null,
  ) => void;
  /** Called when dropped onto another notch to merge them into a shared island. */
  onMergeInto?: (targetNotch: NotchName) => void;
  /** Called when dropped anywhere on the screen with its exact normalized viewport position. */
  onCommitPosition?: (position: NotchPosition) => void;
  /** Legacy fallback called when dropped onto a different perimeter anchor slot. */
  onCommitAnchor?: (targetAnchor: NotchAnchorId) => void;
}

const REPOSITION_ACTIVATION_PX = 6;
const REPOSITION_ACTIVATION_TOUCH_PX = 9;
const REPOSITION_EDGE_TOUCH_PX = 10;
const REPOSITION_EDGE_TOUCH_COARSE_PX = 14;
const MERGE_PROXIMITY_PX = 34;
const MERGE_PROXIMITY_TOUCH_PX = 48;
const MERGE_APPROACH_PX = 128;
const MERGE_APPROACH_TOUCH_PX = 144;
const SNAP_ALIGN_Y_PX = 10;
const SNAP_ALIGN_Y_TOUCH_PX = 16;

function measureCandidateIslandRect(
  candidate: HTMLElement,
  hosts: NodeListOf<HTMLElement>,
): NotchRectSnapshot | null {
  const baseRect = candidate.getBoundingClientRect();
  if (baseRect.width <= 0 || baseRect.height <= 0) return null;

  const leader = candidate.dataset.notchGroupLeader;
  if (!leader) {
    return {
      left: Math.round(baseRect.left),
      top: Math.round(baseRect.top),
      width: Math.round(baseRect.width),
      height: Math.round(baseRect.height),
    };
  }

  let left = baseRect.left;
  let top = baseRect.top;
  let right = baseRect.right;
  let bottom = baseRect.bottom;

  hosts.forEach((host) => {
    if (host.dataset.notchGroupLeader !== leader) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  });

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(Math.max(1, right - left)),
    height: Math.round(Math.max(1, bottom - top)),
  };
}

function findMergeProximity(
  draggedName: NotchName,
  liveRect: { left: number; top: number; right: number; bottom: number },
  ignoredMembers?: readonly NotchName[] | null,
  isCoarsePointer = false,
): NotchMergeProximity | null {
  if (typeof document === "undefined") return null;
  const mergeProximityPx = isCoarsePointer
    ? MERGE_PROXIMITY_TOUCH_PX
    : MERGE_PROXIMITY_PX;
  const mergeApproachPx = isCoarsePointer
    ? MERGE_APPROACH_TOUCH_PX
    : MERGE_APPROACH_PX;
  const alignYPx = isCoarsePointer ? SNAP_ALIGN_Y_TOUCH_PX : SNAP_ALIGN_Y_PX;
  const hosts = document.querySelectorAll<HTMLElement>(
    "[data-notch-slot]:not(.dyn-notch)",
  );
  const liveCx = (liveRect.left + liveRect.right) / 2;
  const liveCy = (liveRect.top + liveRect.bottom) / 2;
  const draggedRect: NotchRectSnapshot = {
    left: Math.round(liveRect.left),
    top: Math.round(liveRect.top),
    width: Math.round(Math.max(1, liveRect.right - liveRect.left)),
    height: Math.round(Math.max(1, liveRect.bottom - liveRect.top)),
  };

  let best: NotchMergeProximity | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  hosts.forEach((candidate) => {
    const candName = candidate.dataset.notchSlot as NotchName | undefined;
    if (!candName || candName === draggedName || !(candName in NOTCH_CONFIG)) {
      return;
    }
    if (ignoredMembers?.includes(candName)) return;
    if (candidate.dataset.notchOpen === "true") return;

    const targetRect = measureCandidateIslandRect(candidate, hosts);
    if (!targetRect) return;

    const targetRight = targetRect.left + targetRect.width;
    const targetBottom = targetRect.top + targetRect.height;

    const gapX = Math.max(0, liveRect.left - targetRight, targetRect.left - liveRect.right);
    const gapY = Math.max(0, liveRect.top - targetBottom, targetRect.top - liveRect.bottom);
    const edgeDist = Math.hypot(gapX, gapY);

    if (edgeDist > mergeApproachPx) return;

    const candCx = targetRect.left + targetRect.width / 2;
    const candCy = targetRect.top + targetRect.height / 2;
    const centerDist = Math.hypot(liveCx - candCx, liveCy - candCy);
    const score = edgeDist * 2 + centerDist * 0.25;

    if (score < bestScore) {
      bestScore = score;
      const locked = edgeDist <= mergeProximityPx;
      const closeness = locked
        ? 1
        : Math.max(
            0.08,
            Math.min(
              0.96,
              1 - (edgeDist - mergeProximityPx) / Math.max(1, mergeApproachPx - mergeProximityPx),
            ),
          );
      const side: "before" | "after" = liveCx < candCx ? "before" : "after";
      const seamX = side === "before" ? targetRect.left : targetRight;
      const snapRect: NotchRectSnapshot = {
        left: side === "before" ? targetRect.left - draggedRect.width : targetRight,
        top: targetRect.top,
        width: draggedRect.width,
        height: targetRect.height,
      };
      best = {
        target: candName,
        closeness: Math.round(closeness * 100) / 100,
        locked,
        side,
        alignedY: Math.abs(liveCy - candCy) <= alignYPx,
        edgeDistance: Math.round(edgeDist),
        seamX,
        targetRect,
        draggedRect,
        snapRect,
      };
    }
  });

  return best;
}

interface FrameDragBounds {
  vw: number;
  vh: number;
  frameLeft: number;
  frameRight: number;
  frameTop: number;
  frameBottom: number;
}

function measureFrameDragBounds(): FrameDragBounds {
  const vw =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const vh =
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 768;

  if (typeof document === "undefined" || typeof window === "undefined") {
    return {
      vw,
      vh,
      frameLeft: 7,
      frameRight: 7,
      frameTop: 2,
      frameBottom: 7,
    };
  }

  const viewportFrame = document.querySelector<HTMLElement>(".viewport-frame");
  if (viewportFrame) {
    const rect = viewportFrame.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const style = window.getComputedStyle(viewportFrame);
      const borderLeft = parseFloat(style.borderLeftWidth) || 0;
      const borderRight = parseFloat(style.borderRightWidth) || 0;
      const borderTop = parseFloat(style.borderTopWidth) || 0;
      const borderBottom = parseFloat(style.borderBottomWidth) || 0;
      return {
        vw,
        vh,
        frameLeft: rect.left + borderLeft,
        frameRight: Math.max(0, vw - rect.right) + borderRight,
        frameTop: rect.top + borderTop,
        frameBottom: Math.max(0, vh - rect.bottom) + borderBottom,
      };
    }
  }

  return {
    vw,
    vh,
    frameLeft: 7,
    frameRight: 7,
    frameTop: 2,
    frameBottom: 7,
  };
}

/**
 * Enables dragging any collapsed notch anywhere across the viewport—docking
 * seamlessly onto any of the 4 frame edges with live concave fillets or
 * floating freely anywhere on screen while staying expandable across all aspect ratios.
 */
export function useNotchRepositionDrag({
  name,
  isOpen,
  currentAnchor,
  groupMembers = null,
  hostRef,
  onDragStateChange,
  onMergeInto,
  onCommitPosition,
  onCommitAnchor,
}: NotchRepositionOptions): void {
  const callbacksRef = useRef({
    isOpen,
    currentAnchor,
    groupMembers,
    onDragStateChange,
    onMergeInto,
    onCommitPosition,
    onCommitAnchor,
  });
  callbacksRef.current = {
    isOpen,
    currentAnchor,
    groupMembers,
    onDragStateChange,
    onMergeInto,
    onCommitPosition,
    onCommitAnchor,
  };

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof window === "undefined") return;

    let active: {
      pointerId: number;
      isCoarse: boolean;
      startX: number;
      startY: number;
      originRect: DOMRect | null;
      bounds: FrameDragBounds;
      dragging: boolean;
      hoverAnchor: NotchAnchorId;
      mergeTarget: NotchName | null;
      mergeApproach: NotchMergeProximity | null;
      lastPosition: NotchPosition | null;
    } | null = null;

    const clearRepositionVisuals = () => {
      withNotchTargets(el, (target) => {
        target.removeAttribute("data-repositioning");
        target.removeAttribute("data-reposition-edge");
        target.removeAttribute("data-reposition-align");
        target.removeAttribute("data-merge-ready");
        target.removeAttribute("data-merge-approaching");
        target.removeAttribute("data-merge-side");
        target.style.removeProperty("--dyn-reposition-x");
        target.style.removeProperty("--dyn-reposition-y");
      });
    };

    const releaseCapture = (pointerId: number) => {
      try {
        if (el.hasPointerCapture?.(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } catch {
        // Synthetic pointer events in tests may not implement pointer capture
      }
    };

    const stopTracking = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
    };

    const cancelDrag = () => {
      if (!active) return;
      const { dragging, pointerId } = active;
      active = null;
      releaseCapture(pointerId);
      stopTracking();
      clearRepositionVisuals();
      if (dragging) {
        callbacksRef.current.onDragStateChange(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelDrag();
      }
    };

    const handleDragStart = (event: DragEvent) => {
      if (!callbacksRef.current.isOpen) {
        event.preventDefault();
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const rawDx = event.clientX - active.startX;
      const rawDy = event.clientY - active.startY;

      const activationPx = active.isCoarse
        ? REPOSITION_ACTIVATION_TOUCH_PX
        : REPOSITION_ACTIVATION_PX;
      if (!active.dragging && Math.hypot(rawDx, rawDy) > activationPx) {
        active.dragging = true;
        const rect = el.getBoundingClientRect();
        active.originRect = rect.width > 0 && rect.height > 0 ? rect : null;
        active.bounds = measureFrameDragBounds();
        try {
          el.setPointerCapture?.(active.pointerId);
        } catch {
          // Ignore capture errors in synthetic test environments
        }
        withNotchTargets(el, (target) => {
          target.setAttribute("data-repositioning", "true");
          target.style.setProperty("--dyn-pull-x", "0px");
          target.style.setProperty("--dyn-pull-y", "0px");
          target.style.setProperty("--dyn-press", "0");
        });
        active.hoverAnchor = resolveNearestNotchAnchor(
          event.clientX,
          event.clientY,
        );
        callbacksRef.current.onDragStateChange({
          notch: name,
          hoverAnchor: active.hoverAnchor,
          mergeTarget: null,
          mergeApproach: null,
        });
      }

      if (!active.dragging) return;
      event.preventDefault();

      let finalDx = rawDx;
      let finalDy = rawDy;
      let visualEdge: NotchSurfaceEdge = "floating";
      let visualAlign: NotchAlign = "center";

      const origin = active.originRect;
      const { vw, vh, frameLeft, frameRight, frameTop, frameBottom } =
        active.bounds;

      let liveRect: { left: number; top: number; right: number; bottom: number };

      if (origin) {
        const minLeft = frameLeft;
        const maxLeft = Math.max(minLeft, vw - frameRight - origin.width);
        const minTop = frameTop;
        const maxTop = Math.max(minTop, vh - frameBottom - origin.height);

        const clampedLeft = Math.max(minLeft, Math.min(maxLeft, origin.left + rawDx));
        const clampedTop = Math.max(minTop, Math.min(maxTop, origin.top + rawDy));

        const distTop = clampedTop - minTop;
        const distBottom = maxTop - clampedTop;
        const distLeft = clampedLeft - minLeft;
        const distRight = maxLeft - clampedLeft;

        const edgeTouchPx = active.isCoarse
          ? REPOSITION_EDGE_TOUCH_COARSE_PX
          : REPOSITION_EDGE_TOUCH_PX;

        // Always move 1:1 with the pointer off any edge — never freeze or trap on an edge.
        // Only reflect live edge contact when physically touching one of the 4 frame borders.
        if (distTop <= edgeTouchPx) {
          visualEdge = "top";
          visualAlign =
            distLeft <= edgeTouchPx
              ? "left"
              : distRight <= edgeTouchPx
                ? "right"
                : "center";
        } else if (distBottom <= edgeTouchPx) {
          visualEdge = "bottom";
          visualAlign =
            distLeft <= edgeTouchPx
              ? "left"
              : distRight <= edgeTouchPx
                ? "right"
                : "center";
        } else if (distLeft <= edgeTouchPx) {
          visualEdge = "left";
          visualAlign = "center";
        } else if (distRight <= edgeTouchPx) {
          visualEdge = "right";
          visualAlign = "center";
        } else {
          visualEdge = "floating";
          visualAlign = "center";
        }

        const spanX = Math.max(1, maxLeft - minLeft);
        const spanY = Math.max(1, maxTop - minTop);
        const normX =
          distLeft <= edgeTouchPx
            ? 0
            : distRight <= edgeTouchPx
              ? 1
              : (clampedLeft - minLeft) / spanX;
        const normY =
          distTop <= edgeTouchPx
            ? 0
            : distBottom <= edgeTouchPx
              ? 1
              : (clampedTop - minTop) / spanY;

        active.lastPosition = buildFreeNotchPosition(normX, normY, visualEdge);
        finalDx = clampedLeft - origin.left;
        finalDy = clampedTop - origin.top;
        liveRect = {
          left: clampedLeft,
          top: clampedTop,
          right: clampedLeft + origin.width,
          bottom: clampedTop + origin.height,
        };
      } else {
        const spanX = Math.max(1, vw - frameLeft - frameRight);
        const spanY = Math.max(1, vh - frameTop - frameBottom);
        const normX = Math.max(0, Math.min(1, (event.clientX - frameLeft) / spanX));
        const normY = Math.max(0, Math.min(1, (event.clientY - frameTop) / spanY));
        const edgeTouchRatio = 0.04;
        visualEdge =
          normY <= edgeTouchRatio
            ? "top"
            : normY >= 1 - edgeTouchRatio
              ? "bottom"
              : normX <= edgeTouchRatio
                ? "left"
                : normX >= 1 - edgeTouchRatio
                  ? "right"
                  : "floating";
        active.lastPosition = buildFreeNotchPosition(normX, normY, visualEdge);
        liveRect = {
          left: event.clientX - 36,
          top: event.clientY - 24,
          right: event.clientX + 36,
          bottom: event.clientY + 24,
        };
      }

      const nextApproach = findMergeProximity(
        name,
        liveRect,
        callbacksRef.current.groupMembers,
        active.isCoarse,
      );
      const nextMergeTarget = nextApproach?.locked ? nextApproach.target : null;
      const isNewMergeTarget = nextMergeTarget !== null;

      const pxX = `${Math.round(finalDx)}px`;
      const pxY = `${Math.round(finalDy)}px`;
      withNotchTargets(el, (target) => {
        target.setAttribute("data-repositioning", "true");
        target.setAttribute("data-reposition-edge", visualEdge);
        target.setAttribute("data-reposition-align", visualAlign);
        if (nextApproach) {
          target.setAttribute("data-merge-approaching", "true");
          target.setAttribute("data-merge-side", nextApproach.side);
        } else {
          target.removeAttribute("data-merge-approaching");
          target.removeAttribute("data-merge-side");
        }
        if (isNewMergeTarget) {
          target.setAttribute("data-merge-ready", "true");
        } else {
          target.removeAttribute("data-merge-ready");
        }
        target.style.setProperty("--dyn-reposition-x", pxX);
        target.style.setProperty("--dyn-reposition-y", pxY);
      });

      const nextAnchor = resolveNearestNotchAnchor(
        event.clientX,
        event.clientY,
      );
      const prevApproach = active.mergeApproach;
      const approachChanged =
        (prevApproach === null) !== (nextApproach === null) ||
        (prevApproach !== null &&
          nextApproach !== null &&
          (prevApproach.target !== nextApproach.target ||
            prevApproach.locked !== nextApproach.locked ||
            prevApproach.side !== nextApproach.side ||
            prevApproach.alignedY !== nextApproach.alignedY ||
            Math.abs(prevApproach.closeness - nextApproach.closeness) >= 0.02 ||
            Math.abs(prevApproach.draggedRect.left - nextApproach.draggedRect.left) >= 2 ||
            Math.abs(prevApproach.draggedRect.top - nextApproach.draggedRect.top) >= 2));

      if (
        nextAnchor !== active.hoverAnchor ||
        nextMergeTarget !== active.mergeTarget ||
        approachChanged
      ) {
        const enteredLock = Boolean(nextApproach?.locked && !prevApproach?.locked);
        const enteredAlign = Boolean(
          nextApproach &&
            nextApproach.alignedY &&
            (!prevApproach || !prevApproach.alignedY || prevApproach.target !== nextApproach.target),
        );
        if (enteredLock) {
          playNotchMagneticSnap();
        } else if (enteredAlign) {
          playNotchAlignTick();
        }

        active.hoverAnchor = nextAnchor;
        active.mergeTarget = nextMergeTarget;
        active.mergeApproach = nextApproach;
        callbacksRef.current.onDragStateChange({
          notch: name,
          hoverAnchor: nextAnchor,
          mergeTarget: nextMergeTarget,
          mergeApproach: nextApproach,
        });
      }
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const finished = active;
      active = null;
      releaseCapture(finished.pointerId);
      stopTracking();
      clearRepositionVisuals();

      if (!finished.dragging) return;

      callbacksRef.current.onDragStateChange(null);

      // Suppress the trailing pointer-generated click fired right after drop
      const suppressClick = (clickEvent: MouseEvent) => {
        if (clickEvent.detail <= 0) return;
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      el.addEventListener("click", suppressClick, { capture: true, once: true });
      window.setTimeout(() => {
        el.removeEventListener("click", suppressClick, { capture: true });
      }, 250);

      const currentMembers = callbacksRef.current.groupMembers;
      if (finished.mergeTarget) {
        const droppedOnOwnGroup =
          currentMembers?.includes(finished.mergeTarget) ?? false;
        if (!droppedOnOwnGroup && callbacksRef.current.onMergeInto) {
          callbacksRef.current.onMergeInto(finished.mergeTarget);
        }
        return;
      }

      if (finished.lastPosition && callbacksRef.current.onCommitPosition) {
        callbacksRef.current.onCommitPosition(finished.lastPosition);
      } else if (
        callbacksRef.current.onCommitAnchor &&
        finished.hoverAnchor !== callbacksRef.current.currentAnchor
      ) {
        callbacksRef.current.onCommitAnchor(finished.hoverAnchor);
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      cancelDrag();
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (callbacksRef.current.isOpen) return;
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target as Element | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable='true'], [data-notch-panel]",
        )
      ) {
        return;
      }
      active = {
        pointerId: event.pointerId,
        isCoarse: event.pointerType === "touch",
        startX: event.clientX,
        startY: event.clientY,
        originRect: null,
        bounds: measureFrameDragBounds(),
        dragging: false,
        hoverAnchor: callbacksRef.current.currentAnchor,
        mergeTarget: null,
        mergeApproach: null,
        lastPosition: null,
      };
      window.addEventListener("pointermove", handlePointerMove, { passive: false });
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("keydown", handleKeyDown);
    };

    el.addEventListener("pointerdown", handlePointerDown);
    el.addEventListener("dragstart", handleDragStart);
    return () => {
      el.removeEventListener("pointerdown", handlePointerDown);
      el.removeEventListener("dragstart", handleDragStart);
      cancelDrag();
    };
  }, [hostRef, name]);
}

/* ==========================================================================
   Collapse Ghost Transition Helper
   ========================================================================== */

const GHOST_MS = 220;
const GHOST_STRIPPED_ATTRIBUTES = [
  "data-notch-panel",
  "role",
  "aria-modal",
  "aria-labelledby",
  "aria-describedby",
] as const;

/**
 * Leaves a temporary inert clone of panel content behind when unmounting so the
 * notch can smoothly fade out its content during shape collapse.
 */
export function leaveNotchGhost(node: HTMLElement | null, host: HTMLElement | null): void {
  if (!node || !host?.isConnected || typeof window === "undefined") return;
  if (prefersReducedMotion()) return;

  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));

  for (const element of [ghost, ...Array.from(ghost.querySelectorAll<HTMLElement>("*"))]) {
    for (const name of GHOST_STRIPPED_ATTRIBUTES) element.removeAttribute(name);
  }

  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.classList.add("dyn-notch-ghost");

  const width = node.getBoundingClientRect().width;
  if (width) ghost.style.width = `${width}px`;

  host.appendChild(ghost);
  window.setTimeout(() => ghost.remove(), GHOST_MS);
}

/**
 * Automatically leaves a collapse ghost clone when `isOpen` transitions from true to false.
 */
export function useNotchGhost(
  isOpen: boolean,
  nodeRef: RefObject<HTMLElement | null>,
  hostRef: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    if (!isOpen) return;
    const node = nodeRef.current;
    const host = hostRef.current;
    return () => leaveNotchGhost(node, host);
  }, [hostRef, isOpen, nodeRef]);
}
