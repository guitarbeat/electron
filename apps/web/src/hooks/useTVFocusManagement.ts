import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  noteXmbUserInput,
  playXmbCue,
  playXmbOpen,
  playXmbSelect,
  preloadXmbSounds,
} from "@/services/xmbAudio";


export type Direction = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
export interface FocusRect { left: number; top: number; right: number; bottom: number; }

/** A moving-wall tile is reachable when most of it is on screen, including posters near the edge. */
export function isMostlyOnScreen(
  box: FocusRect,
  viewportWidth: number,
  viewportHeight: number,
  fraction = 0.45,
): boolean {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  if (width <= 0 || height <= 0) return false;
  const visibleWidth = Math.min(box.right, viewportWidth) - Math.max(box.left, 0);
  const visibleHeight = Math.min(box.bottom, viewportHeight) - Math.max(box.top, 0);
  return visibleWidth >= width * fraction && visibleHeight >= height * fraction;
}

/** Prefer a control in the same row/column before a diagonally closer control. */
export function spatialScore(from: FocusRect, to: FocusRect, direction: Direction): number {
  const horizontal = direction === "ArrowLeft" || direction === "ArrowRight";
  const forward = direction === "ArrowRight" || direction === "ArrowDown" ? 1 : -1;
  const fromMain = horizontal ? (from.left + from.right) / 2 : (from.top + from.bottom) / 2;
  const toMain = horizontal ? (to.left + to.right) / 2 : (to.top + to.bottom) / 2;
  const distance = (toMain - fromMain) * forward;
  if (distance < 4) return Infinity;
  const fromStart = horizontal ? from.top : from.left;
  const fromEnd = horizontal ? from.bottom : from.right;
  const toStart = horizontal ? to.top : to.left;
  const toEnd = horizontal ? to.bottom : to.right;
  const crossGap = Math.max(0, toStart - fromEnd, fromStart - toEnd);
  const crossCenter = Math.abs((toStart + toEnd - fromStart - fromEnd) / 2);
  return distance + crossCenter * 2 + (crossGap > 0 ? 10000 + crossGap * 4 : 0);
}

export type DpadDirection = "up" | "down" | "left" | "right";

export type TVEventType =
  | DpadDirection
  | "select"
  | "playPause"
  | "play"
  | "pause"
  | "menu"
  | "back"
  | "longSelect"
  | "longUp"
  | "longDown"
  | "longLeft"
  | "longRight";

/**
 * Web TV remote event modeled after react-native-tvos `HWEvent`.
 * `eventKeyAction`: 0 = key down, 1 = key up.
 */
export interface TVEvent {
  eventType: TVEventType;
  eventKeyAction?: 0 | 1;
  repeat?: boolean;
  originalEvent?: KeyboardEvent;
  preventDefault: () => void;
  stopPropagation: () => void;
}

export interface UseTVEventHandlerOptions {
  /** Whether the TV event subscription is active. Defaults to `true`. */
  enabled?: boolean;
  /** Listen during the capture phase on `window` so D-pad handlers run before bubbling fallbacks. Defaults to `true`. */
  capture?: boolean;
  /** Also emit keyup events with `eventKeyAction: 1`. Defaults to `false`. */
  includeKeyUp?: boolean;
}

const KEY_TO_TV_EVENT: Record<string, TVEventType> = {
  ArrowUp: "up",
  Up: "up",
  ArrowDown: "down",
  Down: "down",
  ArrowLeft: "left",
  Left: "left",
  ArrowRight: "right",
  Right: "right",
  Enter: "select",
  NumpadEnter: "select",
  Select: "select",
  DPAD_CENTER: "select",
  MediaPlayPause: "playPause",
  MediaPlay: "play",
  MediaPause: "pause",
  ContextMenu: "menu",
  Escape: "back",
  BrowserBack: "back",
  GoBack: "back",
  Back: "back",
  XF86Back: "back",
};

/** Legacy Android TV / Fire OS WebView keyCode fallback when `event.key` is missing or `"Unidentified"`. */
const LEGACY_KEYCODE_TO_TV_EVENT: Readonly<Record<number, TVEventType>> = {
  4: "back",
  13: "select",
  19: "up",
  20: "down",
  21: "left",
  22: "right",
  23: "select",
  82: "menu",
  85: "playPause",
};

const TV_EVENT_TO_DOM_KEY: Readonly<Partial<Record<TVEventType, string>>> = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  select: "Enter",
  back: "GoBack",
  playPause: "MediaPlayPause",
  play: "MediaPlay",
  pause: "MediaPause",
};

const DPAD_DIRECTIONS = new Set<string>(["up", "down", "left", "right"]);
const FOCUSABLE_SELECTOR =
  'button,a[href],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
const OVERLAY_SELECTOR =
  '[role="dialog"],[role="alertdialog"],[data-notch-panel]:not(.dyn-notch-ghost),details[open],.y2k-library-search.is-expanded,.y2k-add-form.is-expanded';
const EDITABLE_SELECTOR = 'input,textarea,select,[contenteditable="true"]';
const TRAPPED_BOUNDARY_SELECTOR =
  '[data-tv-focus-boundary="guest-signin"],[data-tv-focus-boundary-trap="true"]';

const edgeHitTimers = new WeakMap<HTMLElement, number>();

/** Briefly tag the active control so TV remotes give tactile feedback at hard boundaries. */
export function triggerTvEdgeHit(
  element: HTMLElement | null | undefined,
  direction: DpadDirection,
): void {
  if (!element || typeof window === "undefined") return;
  const previousTimer = edgeHitTimers.get(element);
  if (previousTimer !== undefined) {
    window.clearTimeout(previousTimer);
  }
  if (element.dataset.tvEdgeHit === direction) {
    delete element.dataset.tvEdgeHit;
    void element.offsetWidth;
  }
  element.dataset.tvEdgeHit = direction;
  const timer = window.setTimeout(() => {
    if (element.dataset.tvEdgeHit === direction) {
      delete element.dataset.tvEdgeHit;
    }
    edgeHitTimers.delete(element);
  }, 190);
  edgeHitTimers.set(element, timer);
}

function directionFromArrowKey(key: string): DpadDirection | null {
  switch (key) {
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    default:
      return null;
  }
}

/**
 * Translates a DOM KeyboardEvent from a TV remote (Fire TV, Android TV WebView, or keyboard D-pad)
 * into a normalized `TVEventType`.
 */
export function mapKeyboardEventToTVEventType(
  event: KeyboardEvent,
): TVEventType | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;

  const mapped = KEY_TO_TV_EVENT[event.key];
  if (mapped) return mapped;

  if (event.key === "Backspace") {
    const active =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (
      active &&
      (active.matches(EDITABLE_SELECTOR) ||
        active.isContentEditable ||
        Boolean(active.closest("[data-pin-entry]")))
    ) {
      return null;
    }
    return "back";
  }

  if (!event.key || event.key === "Unidentified") {
    const code = event.keyCode || event.which;
    if (code && code in LEGACY_KEYCODE_TO_TV_EVENT) {
      return LEGACY_KEYCODE_TO_TV_EVENT[code];
    }
  }

  return null;
}

/** Normalize Android TV / Fire OS remote key aliases while keeping Escape & Backspace distinct. */
function normalizeNavigationKey(event: KeyboardEvent): string {
  if (event.key === "Escape" || event.key === "Backspace" || event.key === "BrowserBack") {
    return event.key;
  }
  const eventType = mapKeyboardEventToTVEventType(event);
  if (eventType && TV_EVENT_TO_DOM_KEY[eventType]) {
    return TV_EVENT_TO_DOM_KEY[eventType]!;
  }
  return event.key;
}

/**
 * Web-TV counterpart to React Native TV's `useTVEventHandler`.
 * Subscribes to D-pad directional keys, Select, Back, and media remote events
 * and delivers normalized `TVEvent` payloads to `handler`.
 */
export function useTVEventHandler(
  handler: (event: TVEvent) => void,
  options: UseTVEventHandlerOptions = {},
): void {
  const { enabled = true, capture = true, includeKeyUp = false } = options;
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const eventType = mapKeyboardEventToTVEventType(event);
      if (!eventType) return;

      handlerRef.current({
        eventType,
        eventKeyAction: 0,
        repeat: event.repeat,
        originalEvent: event,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const eventType = mapKeyboardEventToTVEventType(event);
      if (!eventType) return;

      handlerRef.current({
        eventType,
        eventKeyAction: 1,
        repeat: false,
        originalEvent: event,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const handleCustomTvEvent = (event: Event) => {
      const detail = (event as CustomEvent<{
        eventType?: TVEventType;
        eventKeyAction?: 0 | 1;
        repeat?: boolean;
      }>).detail;
      if (!detail?.eventType) return;

      handlerRef.current({
        eventType: detail.eventType,
        eventKeyAction: detail.eventKeyAction ?? 0,
        repeat: detail.repeat ?? false,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    window.addEventListener("keydown", handleKeyDown, capture);
    if (includeKeyUp) {
      window.addEventListener("keyup", handleKeyUp, capture);
    }
    window.addEventListener("tv-remote-event", handleCustomTvEvent);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, capture);
      if (includeKeyUp) {
        window.removeEventListener("keyup", handleKeyUp, capture);
      }
      window.removeEventListener("tv-remote-event", handleCustomTvEvent);
    };
  }, [enabled, capture, includeKeyUp]);
}

export type WorkspaceGridNeighbors = Record<DpadDirection, string | null>;
export type WorkspaceGridFocusMap = Record<string, WorkspaceGridNeighbors>;

export interface WorkspaceGridLayoutInput {
  /** Ordered item keys rendered inside the active workspace grid. */
  itemKeys: readonly string[];
  /** Number of columns in the grid (must be >= 1). */
  columns: number;
  /** Optional explicit per-item directional overrides (set a direction to `null` to trap). */
  explicitTargets?: Record<string, Partial<WorkspaceGridNeighbors>>;
}

export interface UseWorkspaceGridFocusOptions {
  /** Ref to the active workspace shell grid container (e.g., `.movie-library-grid`). */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Ordered item keys rendered inside the active workspace shell grid. */
  itemKeys: readonly string[];
  /** Optional explicit column count. When omitted, inferred from live DOM grid geometry. */
  columns?: number;
  /** Enable explicit D-pad grid navigation & containment. Defaults to `true`. */
  enabled?: boolean;
  /** Suspend grid interception while a modal, edit sheet, or external overlay owns focus. */
  suspended?: boolean;
  /** Trap focus within the active workspace shell grid at all edges. Defaults to `true`. */
  trapFocus?: boolean;
  /** Optional explicit per-item directional neighbor overrides. */
  explicitTargets?: Record<string, Partial<WorkspaceGridNeighbors>>;
  /**
   * Optional explicit escape targets when pressing a D-pad key on a boundary edge.
   * When omitted (or returning `null`), focus remains trapped on the active grid item.
   */
  edgeEscapeTargets?: Partial<Record<DpadDirection, () => HTMLElement | null>>;
  /** Called whenever the active focused item key inside the grid changes. */
  onFocusChange?: (key: string, element: HTMLElement) => void;
}

export interface UseWorkspaceGridFocusResult {
  /** Currently focused item key inside the active workspace shell grid, if any. */
  focusedKey: string | null;
  /** Ref callback factory to register a grid item element by its key. */
  registerItem: (key: string) => (element: HTMLElement | null) => void;
  /** Programmatically focus an item in the active workspace shell grid by key. */
  focusItem: (key: string) => boolean;
  /** Compute the explicit target key for a given item key and D-pad direction. */
  getNextTarget: (fromKey: string, direction: DpadDirection) => string | null;
  /** Returns the current explicit 4-way focus target map for all items in the grid. */
  getFocusMap: () => WorkspaceGridFocusMap;
}

function isElementVisible(element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected) return false;
  if (element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return true;
}

function hasActiveOverlayAboveGrid(gridContainer: HTMLElement): boolean {
  const overlays = document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR);
  for (const overlay of overlays) {
    if (gridContainer.contains(overlay)) continue;
    if (isElementVisible(overlay)) return true;
  }
  return false;
}

function getFocusableDescendants(itemEl: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    itemEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(':disabled,[aria-disabled="true"]') &&
      isElementVisible(el),
  );
  return candidates;
}

function resolvePrimaryFocusable(itemEl: HTMLElement): HTMLElement | null {
  const hitArea = itemEl.querySelector<HTMLElement>(
    ".movie-item-details-hit-area",
  );
  if (
    hitArea &&
    hitArea.tabIndex >= 0 &&
    !hitArea.matches(':disabled,[aria-disabled="true"]') &&
    isElementVisible(hitArea)
  ) {
    return hitArea;
  }

  const descendants = getFocusableDescendants(itemEl);
  if (descendants.length > 0) return descendants[0];

  if (
    itemEl.tabIndex >= 0 &&
    !itemEl.matches(':disabled,[aria-disabled="true"]') &&
    isElementVisible(itemEl)
  ) {
    return itemEl;
  }

  return null;
}

/**
 * Pure deterministic builder that maps every grid item key to its explicit
 * `up`, `down`, `left`, and `right` focus targets within the active grid.
 */
export function buildWorkspaceGridFocusMap({
  itemKeys,
  columns,
  explicitTargets,
}: WorkspaceGridLayoutInput): WorkspaceGridFocusMap {
  const safeColumns = Math.max(1, Math.floor(columns));
  const total = itemKeys.length;
  const map: WorkspaceGridFocusMap = {};

  for (let index = 0; index < total; index++) {
    const key = itemKeys[index];
    const row = Math.floor(index / safeColumns);
    const col = index % safeColumns;
    const rowStart = row * safeColumns;
    const rowEnd = Math.min(total - 1, rowStart + safeColumns - 1);

    const left = col > 0 ? itemKeys[index - 1] : null;
    const right = index < rowEnd ? itemKeys[index + 1] : null;
    const up = row > 0 ? itemKeys[(row - 1) * safeColumns + col] : null;

    let down: string | null = null;
    const nextRowStart = (row + 1) * safeColumns;
    if (nextRowStart < total) {
      // On ragged bottom rows, clamp to the last item in the row so Down never drops focus.
      const nextRowIndex = Math.min(total - 1, nextRowStart + col);
      down = itemKeys[nextRowIndex];
    }

    const overrides = explicitTargets?.[key];
    map[key] = {
      up: overrides && "up" in overrides ? (overrides.up ?? null) : up,
      down: overrides && "down" in overrides ? (overrides.down ?? null) : down,
      left: overrides && "left" in overrides ? (overrides.left ?? null) : left,
      right:
        overrides && "right" in overrides ? (overrides.right ?? null) : right,
    };
  }

  return map;
}

/**
 * Detects the active grid column count from rendered DOM item rects or CSS
 * `grid-template-columns`, falling back to 1 when layout geometry is unavailable.
 */
function detectGridColumns(
  container: HTMLElement | null,
  itemElements: HTMLElement[],
): number {
  if (itemElements.length >= 2) {
    const firstRect = itemElements[0].getBoundingClientRect();
    if (firstRect.width > 0 && firstRect.height > 0) {
      const tolerance = Math.max(8, firstRect.height * 0.45);
      let firstRowCount = 1;
      for (let i = 1; i < itemElements.length; i++) {
        const rect = itemElements[i].getBoundingClientRect();
        if (Math.abs(rect.top - firstRect.top) <= tolerance) {
          firstRowCount++;
        } else {
          break;
        }
      }
      if (firstRowCount >= 1) return firstRowCount;
    }
  }

  if (container) {
    const canvas =
      container.querySelector<HTMLElement>(".movie-library-grid__canvas") ??
      container;
    const template = getComputedStyle(canvas).gridTemplateColumns;
    if (template && template !== "none") {
      const tracks = template.trim().split(/\s+/).filter(Boolean);
      if (tracks.length >= 1 && tracks.every((t) => !t.startsWith("repeat"))) {
        return tracks.length;
      }
    }
  }

  return 1;
}

function findItemKeyForElement(
  element: HTMLElement,
  container: HTMLElement,
  itemMap: Map<string, HTMLElement>,
): string | null {
  const keyedAncestor = element.closest<HTMLElement>("[data-grid-item-key]");
  if (keyedAncestor && container.contains(keyedAncestor)) {
    const attrKey = keyedAncestor.getAttribute("data-grid-item-key");
    if (attrKey) return attrKey;
  }

  for (const [key, itemEl] of itemMap.entries()) {
    if (itemEl === element || itemEl.contains(element)) {
      return key;
    }
  }

  return null;
}

/**
 * Custom TV focus management hook built on `useTVEventHandler`.
 * Maps D-pad keys (`up`, `down`, `left`, `right`) to explicit focus targets
 * and keeps focus contained inside the active workspace shell grid.
 */
export function useWorkspaceGridFocus({
  containerRef,
  itemKeys,
  columns,
  enabled = true,
  suspended = false,
  trapFocus = true,
  explicitTargets,
  edgeEscapeTargets,
  onFocusChange,
}: UseWorkspaceGridFocusOptions): UseWorkspaceGridFocusResult {
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const refCallbacksRef = useRef<
    Map<string, (element: HTMLElement | null) => void>
  >(new Map());
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const focusedKeyRef = useRef<string | null>(null);
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;

  const setActiveFocusedKey = useCallback(
    (key: string | null, element?: HTMLElement | null) => {
      focusedKeyRef.current = key;
      setFocusedKey((prev) => (prev === key ? prev : key));
      if (key && element) {
        onFocusChangeRef.current?.(key, element);
      }
    },
    [],
  );

  // Prune stale registered keys when `itemKeys` changes
  const itemKeySet = useMemo(() => new Set(itemKeys), [itemKeys]);
  useEffect(() => {
    for (const key of Array.from(itemRefs.current.keys())) {
      if (!itemKeySet.has(key)) {
        itemRefs.current.delete(key);
        refCallbacksRef.current.delete(key);
      }
    }
  }, [itemKeySet]);

  const registerItem = useCallback((key: string) => {
    let callback = refCallbacksRef.current.get(key);
    if (!callback) {
      callback = (element: HTMLElement | null) => {
        if (element) {
          itemRefs.current.set(key, element);
        } else {
          itemRefs.current.delete(key);
        }
      };
      refCallbacksRef.current.set(key, callback);
    }
    return callback;
  }, []);

  const getItemElement = useCallback(
    (key: string): HTMLElement | null => {
      const registered = itemRefs.current.get(key);
      if (registered?.isConnected) return registered;
      const container = containerRef.current;
      if (!container) return null;
      const candidates = container.querySelectorAll<HTMLElement>(
        "[data-grid-item-key]",
      );
      for (const el of candidates) {
        if (el.getAttribute("data-grid-item-key") === key) {
          return el;
        }
      }
      return null;
    },
    [containerRef],
  );

  const getFocusMap = useCallback((): WorkspaceGridFocusMap => {
    const resolvedColumns =
      typeof columns === "number" && columns >= 1
        ? columns
        : detectGridColumns(
            containerRef.current,
            itemKeys
              .map((key) => getItemElement(key))
              .filter((el): el is HTMLElement => Boolean(el)),
          );

    return buildWorkspaceGridFocusMap({
      itemKeys,
      columns: resolvedColumns,
      explicitTargets,
    });
  }, [columns, containerRef, explicitTargets, getItemElement, itemKeys]);

  const focusItem = useCallback(
    (key: string): boolean => {
      const itemEl = getItemElement(key);
      if (!itemEl) return false;
      const target = resolvePrimaryFocusable(itemEl);
      if (!target) return false;

      target.focus({ preventScroll: true });
      if (!target.closest(".movie-library-grid")) {
        const reduced =
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "nearest",
          inline: "nearest",
        });
      }
      setActiveFocusedKey(key, target);
      return true;
    },
    [getItemElement, setActiveFocusedKey],
  );

  const getNextTarget = useCallback(
    (fromKey: string, direction: DpadDirection): string | null => {
      const map = getFocusMap();
      return map[fromKey]?.[direction] ?? null;
    },
    [getFocusMap],
  );

  // Sync `focusedKey` when focus moves inside the grid via pointer, Tab, or external hooks
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!container.contains(target)) return;
      const key = findItemKeyForElement(target, container, itemRefs.current);
      if (key) {
        setActiveFocusedKey(key, target);
      }
    };

    container.addEventListener("focusin", handleFocusIn);
    return () => container.removeEventListener("focusin", handleFocusIn);
  }, [containerRef, setActiveFocusedKey]);

  // Recover focus back into the active workspace shell grid if the focused item unmounts
  useEffect(() => {
    if (!enabled || suspended || itemKeys.length === 0) return;
    const container = containerRef.current;
    if (!container || !isElementVisible(container)) return;
    if (hasActiveOverlayAboveGrid(container)) return;

    const prevKey = focusedKeyRef.current;
    if (!prevKey || itemKeySet.has(prevKey)) return;

    const active = document.activeElement;
    const focusLost =
      !active ||
      active === document.body ||
      !active.isConnected ||
      container.contains(active);
    if (focusLost) {
      focusItem(itemKeys[0]);
    }
  }, [containerRef, enabled, focusItem, itemKeySet, itemKeys, suspended]);

  const handleTVEvent = useCallback(
    (evt: TVEvent) => {
      if (evt.eventKeyAction === 1) return;
      if (!DPAD_DIRECTIONS.has(evt.eventType)) return;
      const direction = evt.eventType as DpadDirection;

      const container = containerRef.current;
      if (!container || !isElementVisible(container) || itemKeys.length === 0) {
        return;
      }
      if (hasActiveOverlayAboveGrid(container)) return;

      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      // Only claim D-pad events when focus is inside the active workspace shell grid
      // (or when focus dropped to <body> while the grid is the active workspace surface).
      const activeInGrid = Boolean(active && container.contains(active));
      const focusDroppedToBody = !active || active === document.body;

      if (!activeInGrid) {
        if (focusDroppedToBody && trapFocus) {
          const fallbackKey =
            focusedKeyRef.current && itemKeySet.has(focusedKeyRef.current)
              ? focusedKeyRef.current
              : itemKeys[0];
          if (focusItem(fallbackKey)) {
            noteXmbUserInput();
            playXmbCue("cursor", Boolean(evt.repeat));
            evt.preventDefault();
            evt.stopPropagation();
          }
        }
        return;
      }

      // Let editable fields and expanded inline movie booklets keep their own internal controls
      if (
        active &&
        (active.matches(EDITABLE_SELECTOR) ||
          active.isContentEditable ||
          active.closest('[data-inline-booklet="true"]'))
      ) {
        return;
      }

      const currentKey =
        (active && findItemKeyForElement(active, container, itemRefs.current)) ??
        focusedKeyRef.current;
      if (!currentKey) return;

      // Support cards with multiple internal actions (e.g., suggestion Accept/Reject controls)
      // when moving horizontally inside the same card before advancing to the adjacent grid item.
      if (active && (direction === "left" || direction === "right")) {
        const currentItemEl = getItemElement(currentKey);
        if (currentItemEl) {
          const innerFocusables = getFocusableDescendants(currentItemEl);
          if (innerFocusables.length > 1) {
            const innerIdx = innerFocusables.indexOf(active);
            const nextInnerIdx =
              direction === "right" ? innerIdx + 1 : innerIdx - 1;
            if (
              innerIdx >= 0 &&
              nextInnerIdx >= 0 &&
              nextInnerIdx < innerFocusables.length
            ) {
              noteXmbUserInput();
              playXmbCue("cursor", Boolean(evt.repeat));
              innerFocusables[nextInnerIdx].focus({ preventScroll: true });
              evt.preventDefault();
              evt.stopPropagation();
              return;
            }
          }
        }
      }

      const nextKey = getNextTarget(currentKey, direction);
      if (nextKey) {
        if (focusItem(nextKey)) {
          noteXmbUserInput();
          playXmbCue("cursor", Boolean(evt.repeat));
          evt.preventDefault();
          evt.stopPropagation();
          return;
        }
      }

      // Boundary edge reached: honor explicit escape target if configured, otherwise trap in grid.
      const escapeTarget = edgeEscapeTargets?.[direction]?.() ?? null;
      if (escapeTarget && isElementVisible(escapeTarget)) {
        noteXmbUserInput();
        playXmbCue("cursor", Boolean(evt.repeat));
        escapeTarget.focus({ preventScroll: true });
        evt.preventDefault();
        evt.stopPropagation();
        return;
      }

      if (trapFocus) {
        triggerTvEdgeHit(active, direction);
        evt.preventDefault();
        evt.stopPropagation();
      }
    },
    [
      containerRef,
      edgeEscapeTargets,
      focusItem,
      getItemElement,
      getNextTarget,
      itemKeySet,
      itemKeys,
      trapFocus,
    ],
  );

  useTVEventHandler(handleTVEvent, {
    enabled: enabled && !suspended,
    capture: true,
  });

  return {
    focusedKey,
    registerItem,
    focusItem,
    getNextTarget,
    getFocusMap,
  };
}

declare global {
  interface Window { electronTvBack?: () => boolean; }
}

const SELECTOR = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]';
const DIRECTIONS = new Set<string>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

function visible(element: HTMLElement) {
  if (element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  const style = getComputedStyle(element);
  if (style.visibility === "hidden" || style.display === "none") return false;
  if (element.closest("details:not([open])") && element.tagName !== "SUMMARY") return false;
  if (element.closest(".drift-wall")) {
    const box = element.getBoundingClientRect();
    if (!isMostlyOnScreen(
      { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      innerWidth,
      innerHeight,
    )) return false;
  }
  return element.getClientRects().length > 0 && element.offsetWidth > 0 && element.offsetHeight > 0;
}

function focusables(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(SELECTOR)).filter(element =>
    element.tabIndex >= 0 && visible(element) &&
    !element.matches(':disabled,[aria-disabled="true"],.movie-details-modal__backdrop') &&
    // Wrappers duplicate their nested actions. Choose the real button or link.
    !(element.matches('[role="gridcell"],[role="button"]') && element.querySelector("button,a[href],input,select,textarea")),
  );
}

function scopeForFocus(): HTMLElement {
  // An expanded notch holds its menu inside the frame; it traps arrows like a dialog does.
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"],[role="alertdialog"],[data-notch-panel]:not(.dyn-notch-ghost)')).filter(visible);
  const modal = dialogs.filter(dialog => dialog.getAttribute("aria-modal") === "true").at(-1);
  if (modal) return modal;
  const panel = dialogs.at(-1);
  if (panel) return panel;
  const menu = Array.from(document.querySelectorAll<HTMLElement>('details[open]')).filter(visible).at(-1);
  if (menu) return menu;
  const boundary = Array.from(document.querySelectorAll<HTMLElement>(TRAPPED_BOUNDARY_SELECTOR)).filter(visible).at(-1);
  return boundary ?? document.body;
}

function centerGridItem(element: HTMLElement, behavior: ScrollBehavior) {
  const grid = element.closest<HTMLElement>(".movie-library-grid");
  const item = element.closest<HTMLElement>(".movie-library-grid__item");
  if (!grid || !item) return false;
  const size = item.getBoundingClientRect();
  grid.style.setProperty("--grid-focus-width", `${size.width}px`);
  grid.style.setProperty("--grid-focus-height", `${size.height}px`);
  grid.style.setProperty("--grid-viewport-width", `${grid.clientWidth}px`);
  grid.style.setProperty("--grid-viewport-height", `${grid.clientHeight}px`);
  grid.dataset.centeredNavigation = "true";
  const scrollToCenter = () => {
    const box = item.getBoundingClientRect();
    const viewport = grid.getBoundingClientRect();
    grid.scrollTo({
      left: grid.scrollLeft + box.left + box.width / 2 - viewport.left - grid.clientWidth / 2,
      top: grid.scrollTop + box.top + box.height / 2 - viewport.top - grid.clientHeight / 2,
      behavior,
    });
  };
  scrollToCenter();
  // The centered-navigation padding lands with the dataset flip; re-center
  // on the next frame once that layout is in place.
  requestAnimationFrame(scrollToCenter);
  return true;
}

function focusAndReveal(element: HTMLElement) {
  element.focus({ preventScroll: true });
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  // Grid focus is centered by the focusin listener below. Starting a second
  // smooth scroll here restarts WebView's native animation on every D-pad move.
  if (!element.closest(".movie-library-grid")) {
    element.scrollIntoView({ behavior, block: "nearest", inline: "nearest" });
  }
}

/** A textarea keeps Up/Down for its own lines until the caret reaches the first or last line. */
function caretAtEdge(field: HTMLTextAreaElement, key: string) {
  if (field.selectionStart !== field.selectionEnd) return false;
  const caret = field.selectionStart;
  return key === "ArrowUp" ? !field.value.slice(0, caret).includes("\n") : !field.value.slice(caret).includes("\n");
}

/**
 * Spatial arrow-key navigation. On TV (`enabled`) it drives the whole remote, including Back,
 * media keys, and focus recovery. On desktop the same arrows, Escape/Backspace, and menu
 * trapping work from the keyboard, but focus is never moved on its own while the mouse is in use.
 */
export function useTvSpatialNavigation(enabled = true) {
  useEffect(() => {
    let currentScope: HTMLElement = document.body;
    const returnFocus = new WeakMap<HTMLElement, HTMLElement>();
    const focusHistory: HTMLElement[] = [];
    let lastFocus: HTMLElement | null = null;
    let tvFocusedEl: HTMLElement | null = null;
    let frame = 0;
    let dialogOpen = false;
    preloadXmbSounds();

    const setTvFocused = (element: HTMLElement | null) => {
      if (tvFocusedEl && tvFocusedEl !== element) {
        delete tvFocusedEl.dataset.tvFocused;
      }
      if (enabled && element && element !== document.body) {
        element.dataset.tvFocused = "true";
        tvFocusedEl = element;
      } else {
        tvFocusedEl = null;
      }
    };

    const rememberOpener = (scope: HTMLElement, opener: HTMLElement | null) => {
      if (!opener || scope === document.body || scope.contains(opener)) return;
      if (!returnFocus.has(scope)) {
        returnFocus.set(scope, opener);
      }
      if (focusHistory.at(-1) !== opener) {
        focusHistory.push(opener);
        if (focusHistory.length > 8) focusHistory.shift();
      }
    };

    const popValidOpener = (nextScope: HTMLElement, primary?: HTMLElement): HTMLElement | null => {
      if (primary?.isConnected && visible(primary) && nextScope.contains(primary)) {
        return primary;
      }
      while (focusHistory.length > 0) {
        const candidate = focusHistory.pop();
        if (candidate?.isConnected && visible(candidate) && nextScope.contains(candidate)) {
          return candidate;
        }
      }
      return null;
    };

    const reconcile = (recoverFocus = enabled) => {
      const nextScope = scopeForFocus();
      const nextDialog = nextScope !== document.body
        && (nextScope.getAttribute("role") === "dialog" || nextScope.getAttribute("role") === "alertdialog" || nextScope.hasAttribute("data-notch-panel"));
      if (nextDialog && !dialogOpen) playXmbOpen();
      dialogOpen = nextDialog;
      if (nextScope !== currentScope) {
        const closingScope = currentScope;
        if (nextScope !== document.body) {
          const fallbackOpener = closingScope !== document.body ? returnFocus.get(closingScope) ?? lastFocus : lastFocus;
          rememberOpener(nextScope, lastFocus && !closingScope.contains(lastFocus) ? lastFocus : fallbackOpener);
        }
        const restore = popValidOpener(nextScope, returnFocus.get(closingScope));
        const active = document.activeElement;
        const alreadyMoved = active instanceof HTMLElement && active !== document.body &&
          nextScope.contains(active) && !closingScope.contains(active) && visible(active);
        currentScope = nextScope;
        if (restore) {
          // A component or the user may already have moved focus while the overlay closed.
          if (!alreadyMoved) focusAndReveal(restore);
          return;
        }
        if (nextScope !== document.body && (enabled || (!alreadyInside(nextScope) && nextScope.dataset.tvFocusBoundary !== "guest-signin"))) {
          const preferred = nextScope.querySelector<HTMLElement>("[data-tv-autofocus]");
          const first = preferred && visible(preferred) && !preferred.matches(':disabled,[aria-disabled="true"]')
            ? preferred
            : focusables(nextScope).find(element => element.tagName !== "SUMMARY");
          if (first) { focusAndReveal(first); return; }
        }
      }
      if (!recoverFocus) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || active === document.body || !visible(active) || !currentScope.contains(active)) {
        const preferred = currentScope === document.body
          ? document.querySelector<HTMLElement>('.movie-library-grid [data-movie-id] .movie-item-details-hit-area')
          : null;
        const first = preferred ?? focusables(currentScope)[0];
        if (first) focusAndReveal(first);
      }
    };

    // A menu or dialog that already focused its own field (chat, picker) keeps that focus.
    const alreadyInside = (scope: HTMLElement) => {
      const active = document.activeElement;
      return active instanceof HTMLElement && active !== document.body && scope.contains(active) && visible(active);
    };

    const dispatchEscape = () => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    };
    const collapseSuggestion = () => {
      const expanded = document.activeElement?.closest('[data-tv-expanded="true"]');
      const toggle = expanded?.querySelector<HTMLElement>(".movie-item-details-hit-area");
      if (!toggle) return false;
      toggle.click(); return true;
    };
    const back = () => {
      noteXmbUserInput();
      if (collapseSuggestion()) {
        playXmbCue("cancel");
        return true;
      }
      const scope = scopeForFocus();
      if (scope !== document.body) {
        if (scope instanceof HTMLDetailsElement) {
          scope.open = false;
          scope.querySelector<HTMLElement>("summary")?.focus();
        } else {
          const close = scope.querySelector<HTMLElement>('[data-tv-close],button[aria-label="Close details"],button[aria-label="Close games"],button[aria-label="Close movie picker"],button[aria-label="Close settings"],button[aria-label="Close chat"],button[aria-label="Close"],button[aria-label="Cancel"]');
          if (close) close.click();
          else dispatchEscape();
        }
        playXmbCue("cancel");
        return true;
      }
      if (document.querySelector('.is-autocomplete-active,.y2k-library-search.is-expanded,.y2k-add-form.is-expanded,[data-inline-booklet="true"]')) {
        dispatchEscape();
        playXmbCue("cancel");
        return true;
      }
      return false;
    };
    if (enabled) window.electronTvBack = back;

    const onKey = (event: KeyboardEvent) => {
      const key = normalizeNavigationKey(event);
      if (!enabled) {
        // Desktop: leave shortcuts, text selection, and media keys to the browser and components.
        if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && DIRECTIONS.has(key))) return;
        if (!DIRECTIONS.has(key) && !["Escape", "Backspace", "Enter"].includes(key)) return;
      }
      noteXmbUserInput();
      const audio = (window as Window & { _sharedAudioContext?: AudioContext })._sharedAudioContext;
      if (audio?.state === "suspended") void audio.resume().catch(() => {});
      // Existing form, autocomplete, and dialog Escape/Enter handlers keep their behavior.
      if (event.defaultPrevented) return;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // Directional notch expansion at viewport edges: Down on bottom notch, Up on top notch.
      if (
        ((key === "ArrowDown" && active?.matches('[data-notch-trigger="bottom"][aria-expanded="false"]')) ||
         (key === "ArrowUp" && active?.matches('[data-notch-trigger="top"][aria-expanded="false"]'))) &&
        scopeForFocus() === document.body
      ) {
        playXmbSelect();
        active.click();
        event.preventDefault(); event.stopPropagation(); return;
      }
      // Search quick-pick chip routing from the expanded Search input and back.
      if (key === "ArrowDown" && active?.matches(".y2k-library-search.is-expanded input")) {
        const firstChip = active.closest(".y2k-library-search")?.querySelector<HTMLElement>(".dyn-notch-quick-picks__chip");
        if (firstChip && visible(firstChip)) {
          playXmbCue("cursor", event.repeat);
          focusAndReveal(firstChip);
          setTvFocused(firstChip);
          event.preventDefault(); event.stopPropagation(); return;
        }
      }
      if (key === "ArrowUp" && active?.matches(".dyn-notch-quick-picks__chip")) {
        const searchInput = active.closest(".y2k-library-search")?.querySelector<HTMLElement>("input");
        if (searchInput && visible(searchInput)) {
          playXmbCue("cursor", event.repeat);
          focusAndReveal(searchInput);
          setTvFocused(searchInput);
          event.preventDefault(); event.stopPropagation(); return;
        }
      }
      // WAI-ARIA tablist D-pad support: Left/Right switches tabs, Down enters active tabpanel.
      if (active?.matches('[role="tab"]') && DIRECTIONS.has(key)) {
        const tablist = active.closest<HTMLElement>('[role="tablist"]');
        if (tablist) {
          if (key === "ArrowLeft" || key === "ArrowRight") {
            const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]')).filter(visible);
            const idx = tabs.indexOf(active);
            if (idx >= 0 && tabs.length > 1) {
              const nextTab = tabs[(idx + (key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
              playXmbCue("cursor", event.repeat);
              nextTab.click();
              focusAndReveal(nextTab);
              setTvFocused(nextTab);
              event.preventDefault(); event.stopPropagation(); return;
            }
          } else if (key === "ArrowDown") {
            const panelId = active.getAttribute("aria-controls");
            const panel = panelId ? document.getElementById(panelId) : null;
            if (panel && visible(panel)) {
              const preferred = panel.querySelector<HTMLElement>("[data-tv-autofocus]");
              const target = (preferred && visible(preferred) ? preferred : focusables(panel)[0]) ?? null;
              if (target) {
                playXmbCue("cursor", event.repeat);
                focusAndReveal(target);
                setTvFocused(target);
                event.preventDefault(); event.stopPropagation(); return;
              }
            }
          }
        }
      }
      if (DIRECTIONS.has(key)) {
        const editing = active?.matches('input,textarea,[contenteditable="true"]');
        if (editing && (key === "ArrowLeft" || key === "ArrowRight")) return;
        if (active?.matches('input[role="combobox"][aria-expanded="true"]') && (key === "ArrowUp" || key === "ArrowDown")) return;
        if (active?.matches('input[type="range"],select')) return;
        if (!enabled && active instanceof HTMLTextAreaElement && !caretAtEdge(active, key)) return;
        // Rich editors often focus a child of the editable root, so ask the element itself.
        if (!enabled && active?.isContentEditable) return;
        // Comboboxes step through their suggestions; Escape leaves them. Widgets that use arrows
        // themselves (the quiz XY grid) opt out with data-arrow-keys="native".
        if (!enabled && active?.matches('input[role="combobox"]') && (key === "ArrowUp" || key === "ArrowDown")) return;
        if (!enabled && active?.closest('[data-arrow-keys="native"]')) return;
        if (enabled) reconcile();
        else {
          // The first arrow press from an unfocused page (or a stray click outside an open
          // menu) lands focus somewhere useful instead of moving from <body>.
          const before = document.activeElement;
          reconcile(true);
          if (document.activeElement !== before) {
            playXmbCue("cursor", event.repeat);
            event.preventDefault(); event.stopPropagation(); return;
          }
        }
        const scope = scopeForFocus();
        const origin = document.activeElement as HTMLElement;
        let candidates = focusables(scope).filter(element => element !== origin);
        const from = origin.getBoundingClientRect();
        const grid = origin.closest(".movie-library-grid");
        const horizontal = key === "ArrowLeft" || key === "ArrowRight";
        if (grid) {
          const inGrid = candidates.filter(element => {
            const box = element.getBoundingClientRect();
            return grid.contains(element) && Number.isFinite(spatialScore(from, box, key as Direction)) &&
              (!horizontal || (box.top < from.bottom && box.bottom > from.top));
          });
          if (inGrid.length) candidates = inGrid;
          else if (horizontal) {
            focusAndReveal(origin);
            setTvFocused(origin);
            const hitDir = directionFromArrowKey(key);
            if (hitDir) triggerTvEdgeHit(origin, hitDir);
            event.preventDefault(); event.stopPropagation(); return;
          }
        } else if (scope === document.body &&
          ((key === "ArrowDown" && from.top < innerHeight / 3) ||
           (key === "ArrowUp" && from.top > innerHeight * 2 / 3))) {
          const allGridCandidates = candidates.filter(element => element.closest(".movie-library-grid,.drift-wall"));
          const gridCandidates = allGridCandidates.filter(element => {
            const box = element.getBoundingClientRect();
            return box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight;
          });
          if (gridCandidates.length) candidates = gridCandidates;
          else if (allGridCandidates.length) candidates = allGridCandidates;
        }
        let best: HTMLElement | undefined;
        let score = Infinity;
        for (const candidate of candidates) {
          const value = spatialScore(from, candidate.getBoundingClientRect(), key as Direction);
          if (value < score) { score = value; best = candidate; }
        }
        if (best && best !== origin) {
          playXmbCue("cursor", event.repeat);
          focusAndReveal(best);
          setTvFocused(best);
        } else {
          setTvFocused(origin);
          const hitDir = directionFromArrowKey(key);
          if (hitDir) triggerTvEdgeHit(origin, hitDir);
        }
        event.preventDefault();
        event.stopPropagation();
      } else if (key === "Escape") {
        if (collapseSuggestion()) {
          playXmbCue("cancel");
          event.preventDefault(); event.stopPropagation(); return;
        }
        // Handle Back before component listeners, without redispatching recursively.
        const scope = scopeForFocus();
        const close = scope !== document.body && scope.querySelector<HTMLElement>('[data-tv-close],button[aria-label="Close details"],button[aria-label="Close games"],button[aria-label="Close movie picker"],button[aria-label="Close settings"],button[aria-label="Close chat"]');
        if (scope instanceof HTMLDetailsElement) {
          scope.open = false;
          scope.querySelector<HTMLElement>("summary")?.focus();
          playXmbCue("cancel");
          event.preventDefault(); event.stopPropagation();
        } else if (close) {
          close.click();
          playXmbCue("cancel");
          event.preventDefault(); event.stopPropagation();
        }
      } else if (key === "GoBack" || key === "BrowserBack") {
        if (back()) { event.preventDefault(); event.stopPropagation(); }
      } else if (key === "Backspace") {
        if (
          active?.matches("input,textarea,select") ||
          active?.isContentEditable ||
          active?.closest("[data-pin-entry]")
        ) return;
        if (back()) { event.preventDefault(); event.stopPropagation(); }
      } else if (key === "Enter" && !event.repeat && active?.matches('button,a[href],summary,[role="button"],[role="gridcell"],[role="tab"],[role="radio"],[role="switch"]')) {
        playXmbSelect();
        if (enabled) {
          active.dataset.tvPressed = "true";
          setTvFocused(active);
          window.setTimeout(() => {
            if (active.dataset.tvPressed === "true") delete active.dataset.tvPressed;
          }, 140);
        }
        if (
          active.matches('[role="button"]:not(button),[role="gridcell"]') ||
          (event.key !== "Enter" && event.key !== "NumpadEnter" && active.matches("button,a[href],summary,[role='tab'],[role='radio'],[role='switch']"))
        ) {
          active.click();
          event.preventDefault();
          event.stopPropagation();
        }
      } else if (key === "MediaPlayPause" || key === "MediaPlay" || key === "MediaPause") {
        if (event.repeat) { event.preventDefault(); return; }
        const media = document.querySelector<HTMLMediaElement>("video,audio");
        if (media) {
          if (key === "MediaPause" || (key === "MediaPlayPause" && !media.paused)) media.pause();
          else void media.play().catch(() => {});
        }
        window.dispatchEvent(new CustomEvent("electron-tv-media", { detail: key }));
        event.preventDefault();
      }
    };
    let lastPointerFocusAt = 0;
    const notePointerFocus = () => {
      lastPointerFocusAt = Date.now();
      setTvFocused(null);
    };
    const onFocus = (event: FocusEvent) => {
      // Center grid focus for keyboard/remote/programmatic focus. Pointer
      // clicks already show the card under the cursor, so do not yank the
      // grid when focus came from a click moments earlier.
      const fromPointer = Date.now() - lastPointerFocusAt < 500;
      if (event.target instanceof HTMLElement && (enabled || !fromPointer)) {
        centerGridItem(event.target, matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
      }
      if (enabled && event.target instanceof HTMLElement && !fromPointer) {
        setTvFocused(event.target);
      }
      if (event.target instanceof HTMLElement && currentScope.contains(event.target) && scopeForFocus() === currentScope) lastFocus = event.target;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target === tvFocusedEl) {
        delete event.target.dataset.tvFocused;
        tvFocusedEl = null;
      }
    };
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => reconcile());
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "inert", "open", "aria-hidden", "disabled"] });
    if (enabled) frame = requestAnimationFrame(() => reconcile());
    const resize = () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest('[data-centered-navigation="true"]')) centerGridItem(active, "auto");
    };
    window.addEventListener("resize", resize);
    // Capture directions before DriftWall's local roving focus can trap the remote in the wall.
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", noteXmbUserInput, true);
    document.addEventListener("pointerdown", notePointerFocus, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", noteXmbUserInput, true);
      document.removeEventListener("pointerdown", notePointerFocus, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocusOut);
      setTvFocused(null);
      window.removeEventListener("resize", resize);
      if (enabled) delete window.electronTvBack;
    };
  }, [enabled]);
}

export interface TVFocusState {
  /** Key of the currently focused grid element within the workspace shell. */
  activeKey: string | null;
  /** Zero-based index of the active grid element inside `itemKeys`, or `-1`. */
  activeIndex: number;
  /** Zero-based row coordinate of the active element, or `-1`. */
  row: number;
  /** Zero-based column coordinate of the active element, or `-1`. */
  col: number;
  /** Currently focused DOM element inside the workspace shell grid. */
  activeElement: HTMLElement | null;
}

export interface UseTVFocusManagementOptions {
  /** Ref to the active workspace shell grid container (e.g., `.movie-library-grid`). */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Ordered keys for grid elements inside the active workspace shell. */
  itemKeys: readonly string[];
  /** Optional explicit column count; auto-detected from rendered grid geometry when omitted. */
  columns?: number;
  /** Whether D-pad interception is active. Defaults to `true`. */
  enabled?: boolean;
  /** Suspend interception when an external modal or editor owns focus. Defaults to `false`. */
  suspended?: boolean;
  /** Keep focus contained within the active workspace shell grid at all boundaries. Defaults to `true`. */
  trapFocus?: boolean;
  /** Optional explicit directional neighbor overrides keyed by item key. */
  explicitTargets?: Record<string, Partial<WorkspaceGridNeighbors>>;
  /** Optional boundary escape resolvers when a direction should intentionally leave the grid. */
  edgeEscapeTargets?: Partial<Record<DpadDirection, () => HTMLElement | null>>;
  /** Optional listener invoked when the ref-based focus state updates. */
  onFocusChange?: (state: Readonly<TVFocusState>) => void;
}

export interface UseTVFocusManagementResult {
  /** Ref-based focus state updated synchronously without causing React re-renders on D-pad navigation. */
  focusStateRef: React.RefObject<TVFocusState>;
  /** Ref callback factory that registers each grid element by key. */
  registerElement: (key: string) => (element: HTMLElement | null) => void;
  /** Programmatically focus a grid element by key. */
  focusElement: (key: string) => boolean;
  /** Programmatically focus a grid element by zero-based index. */
  focusByIndex: (index: number) => boolean;
  /** Programmatically shift focus to the adjacent grid element in the given D-pad direction. */
  shiftFocus: (direction: DpadDirection, options?: { repeat?: boolean }) => boolean;
  /** Resolve the adjacent grid element key for a D-pad direction without moving focus. */
  getAdjacentKey: (direction: DpadDirection, fromKey?: string | null) => string | null;
}

function isVisible(element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected) return false;
  if (element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return true;
}

function hasActiveOverlay(gridContainer: HTMLElement): boolean {
  const overlays = document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR);
  for (const overlay of overlays) {
    if (gridContainer.contains(overlay)) continue;
    if (isVisible(overlay)) return true;
  }
  return false;
}

function getInnerFocusables(itemEl: HTMLElement): HTMLElement[] {
  return Array.from(
    itemEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(':disabled,[aria-disabled="true"]') &&
      isVisible(el),
  );
}

function resolveGridItemTarget(itemEl: HTMLElement): HTMLElement | null {
  const hitArea = itemEl.querySelector<HTMLElement>(
    ".movie-item-details-hit-area",
  );
  if (
    hitArea &&
    hitArea.tabIndex >= 0 &&
    !hitArea.matches(':disabled,[aria-disabled="true"]') &&
    isVisible(hitArea)
  ) {
    return hitArea;
  }

  const descendants = getInnerFocusables(itemEl);
  if (descendants.length > 0) return descendants[0];

  if (
    itemEl.tabIndex >= 0 &&
    !itemEl.matches(':disabled,[aria-disabled="true"]') &&
    isVisible(itemEl)
  ) {
    return itemEl;
  }

  return null;
}

function detectColumns(
  container: HTMLElement | null,
  elements: HTMLElement[],
): number {
  if (elements.length >= 2) {
    const first = elements[0].getBoundingClientRect();
    if (first.width > 0 && first.height > 0) {
      const tolerance = Math.max(8, first.height * 0.45);
      let count = 1;
      for (let i = 1; i < elements.length; i++) {
        const rect = elements[i].getBoundingClientRect();
        if (Math.abs(rect.top - first.top) <= tolerance) {
          count++;
        } else {
          break;
        }
      }
      if (count >= 1) return count;
    }
  }

  if (container) {
    const canvas =
      container.querySelector<HTMLElement>(".movie-library-grid__canvas") ??
      container;
    const template = getComputedStyle(canvas).gridTemplateColumns;
    if (template && template !== "none") {
      const tracks = template.trim().split(/\s+/).filter(Boolean);
      if (tracks.length >= 1 && tracks.every((t) => !t.startsWith("repeat"))) {
        return tracks.length;
      }
    }
  }

  return 1;
}

function resolveKeyFromElement(
  element: HTMLElement,
  container: HTMLElement,
  registry: Map<string, HTMLElement>,
): string | null {
  const keyedAncestor = element.closest<HTMLElement>("[data-grid-item-key]");
  if (keyedAncestor && container.contains(keyedAncestor)) {
    const attrKey = keyedAncestor.getAttribute("data-grid-item-key");
    if (attrKey) return attrKey;
  }

  for (const [key, itemEl] of registry.entries()) {
    if (itemEl === element || itemEl.contains(element)) {
      return key;
    }
  }

  return null;
}

/**
 * Custom TV focus management hook backed by `useTVEventHandler` and a ref-based focus state.
 * Intercepts D-pad navigation events (`up`, `down`, `left`, `right`) and shifts focus
 * programmatically to adjacent grid elements inside the active workspace shell without
 * forcing React re-renders on every directional key press.
 */
export function useTVFocusManagement({
  containerRef,
  itemKeys,
  columns,
  enabled = true,
  suspended = false,
  trapFocus = true,
  explicitTargets,
  edgeEscapeTargets,
  onFocusChange,
}: UseTVFocusManagementOptions): UseTVFocusManagementResult {
  const elementRegistryRef = useRef<Map<string, HTMLElement>>(new Map());
  const refCallbacksRef = useRef<
    Map<string, (element: HTMLElement | null) => void>
  >(new Map());
  const activeItemNodeRef = useRef<HTMLElement | null>(null);
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;

  const focusStateRef = useRef<TVFocusState>({
    activeKey: null,
    activeIndex: -1,
    row: -1,
    col: -1,
    activeElement: null,
  });

  const itemKeySet = useMemo(() => new Set(itemKeys), [itemKeys]);

  // Prune stale registered elements when itemKeys changes
  useEffect(() => {
    for (const key of Array.from(elementRegistryRef.current.keys())) {
      if (!itemKeySet.has(key)) {
        elementRegistryRef.current.delete(key);
        refCallbacksRef.current.delete(key);
      }
    }
  }, [itemKeySet]);

  const registerElement = useCallback((key: string) => {
    let cb = refCallbacksRef.current.get(key);
    if (!cb) {
      cb = (element: HTMLElement | null) => {
        if (element) {
          elementRegistryRef.current.set(key, element);
        } else {
          elementRegistryRef.current.delete(key);
        }
      };
      refCallbacksRef.current.set(key, cb);
    }
    return cb;
  }, []);

  const getRegisteredElement = useCallback(
    (key: string): HTMLElement | null => {
      const registered = elementRegistryRef.current.get(key);
      if (registered?.isConnected) return registered;
      const container = containerRef.current;
      if (!container) return null;
      const nodes = container.querySelectorAll<HTMLElement>(
        "[data-grid-item-key]",
      );
      for (const node of nodes) {
        if (node.getAttribute("data-grid-item-key") === key) return node;
      }
      return null;
    },
    [containerRef],
  );

  const resolveColumnCount = useCallback((): number => {
    if (typeof columns === "number" && columns >= 1) {
      return Math.floor(columns);
    }
    const mountedElements = itemKeys
      .map((key) => getRegisteredElement(key))
      .filter((el): el is HTMLElement => Boolean(el));
    return detectColumns(containerRef.current, mountedElements);
  }, [columns, containerRef, getRegisteredElement, itemKeys]);

  const getFocusMap = useCallback((): WorkspaceGridFocusMap => {
    return buildWorkspaceGridFocusMap({
      itemKeys,
      columns: resolveColumnCount(),
      explicitTargets,
    });
  }, [explicitTargets, itemKeys, resolveColumnCount]);

  const commitFocusState = useCallback(
    (key: string | null, activeElement: HTMLElement | null, itemNode: HTMLElement | null) => {
      if (activeItemNodeRef.current && activeItemNodeRef.current !== itemNode) {
        delete activeItemNodeRef.current.dataset.gridFocused;
      }
      if (itemNode) {
        itemNode.dataset.gridFocused = "true";
      }
      activeItemNodeRef.current = itemNode;

      const prev = focusStateRef.current;
      const index = key ? itemKeys.indexOf(key) : -1;
      const colCount = resolveColumnCount();
      const row = index >= 0 ? Math.floor(index / colCount) : -1;
      const col = index >= 0 ? index % colCount : -1;
      if (
        prev.activeKey === key &&
        prev.activeElement === activeElement &&
        prev.activeIndex === index &&
        prev.row === row &&
        prev.col === col
      ) {
        return;
      }

      const nextState: TVFocusState = {
        activeKey: key,
        activeIndex: index,
        row,
        col,
        activeElement,
      };
      focusStateRef.current = nextState;
      onFocusChangeRef.current?.(nextState);
    },
    [itemKeys, resolveColumnCount],
  );

  const focusElement = useCallback(
    (key: string): boolean => {
      const itemNode = getRegisteredElement(key);
      if (!itemNode) return false;
      const target = resolveGridItemTarget(itemNode);
      if (!target) return false;

      target.focus({ preventScroll: true });
      if (!target.closest(".movie-library-grid")) {
        const reduced =
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "nearest",
          inline: "nearest",
        });
      }

      commitFocusState(key, target, itemNode);
      return true;
    },
    [commitFocusState, getRegisteredElement],
  );

  const focusByIndex = useCallback(
    (index: number): boolean => {
      if (index < 0 || index >= itemKeys.length) return false;
      return focusElement(itemKeys[index]);
    },
    [focusElement, itemKeys],
  );

  const getAdjacentKey = useCallback(
    (direction: DpadDirection, fromKey?: string | null): string | null => {
      const originKey = fromKey ?? focusStateRef.current.activeKey;
      if (!originKey) return null;
      const map = getFocusMap();
      return map[originKey]?.[direction] ?? null;
    },
    [getFocusMap],
  );

  const shiftFocus = useCallback(
    (direction: DpadDirection, options?: { repeat?: boolean }): boolean => {
      const container = containerRef.current;
      if (!container || !isVisible(container) || itemKeys.length === 0) {
        return false;
      }

      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const resolvedKey =
        (active &&
          container.contains(active) &&
          resolveKeyFromElement(active, container, elementRegistryRef.current)) ||
        focusStateRef.current.activeKey;

      if (!resolvedKey || !itemKeySet.has(resolvedKey)) {
        const moved = focusElement(itemKeys[0]);
        if (moved) {
          noteXmbUserInput();
          playXmbCue("cursor", Boolean(options?.repeat));
        }
        return moved;
      }

      // Support stepping horizontally through multiple controls inside a single card
      // (such as suggestion Accept/Reject buttons) before advancing to the next grid cell.
      if (
        active &&
        container.contains(active) &&
        (direction === "left" || direction === "right")
      ) {
        const currentItem = getRegisteredElement(resolvedKey);
        if (currentItem) {
          const innerFocusables = getInnerFocusables(currentItem);
          if (innerFocusables.length > 1) {
            const idx = innerFocusables.indexOf(active);
            const nextIdx = direction === "right" ? idx + 1 : idx - 1;
            if (idx >= 0 && nextIdx >= 0 && nextIdx < innerFocusables.length) {
              innerFocusables[nextIdx].focus({ preventScroll: true });
              commitFocusState(resolvedKey, innerFocusables[nextIdx], currentItem);
              noteXmbUserInput();
              playXmbCue("cursor", Boolean(options?.repeat));
              return true;
            }
          }
        }
      }

      const nextKey = getAdjacentKey(direction, resolvedKey);
      if (nextKey && focusElement(nextKey)) {
        noteXmbUserInput();
        playXmbCue("cursor", Boolean(options?.repeat));
        return true;
      }

      const escapeTarget = edgeEscapeTargets?.[direction]?.() ?? null;
      if (escapeTarget && isVisible(escapeTarget)) {
        escapeTarget.focus({ preventScroll: true });
        noteXmbUserInput();
        playXmbCue("cursor", Boolean(options?.repeat));
        return true;
      }

      return false;
    },
    [
      commitFocusState,
      containerRef,
      edgeEscapeTargets,
      focusElement,
      getAdjacentKey,
      getRegisteredElement,
      itemKeySet,
      itemKeys,
    ],
  );

  // Sync ref-based focus state when focus enters any grid element via mouse, Tab, or external focus calls
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !container.contains(target)) {
        return;
      }
      const key = resolveKeyFromElement(
        target,
        container,
        elementRegistryRef.current,
      );
      if (key) {
        commitFocusState(key, target, getRegisteredElement(key));
      }
    };

    container.addEventListener("focusin", handleFocusIn);
    return () => container.removeEventListener("focusin", handleFocusIn);
  }, [commitFocusState, containerRef, getRegisteredElement]);

  // Recover focus to the nearest surviving grid item if the active item unmounts
  useEffect(() => {
    if (!enabled || suspended || itemKeys.length === 0) return;
    const container = containerRef.current;
    if (!container || !isVisible(container) || hasActiveOverlay(container)) {
      return;
    }

    const prevKey = focusStateRef.current.activeKey;
    if (!prevKey || itemKeySet.has(prevKey)) return;

    const active = document.activeElement;
    const focusDropped =
      !active ||
      active === document.body ||
      !active.isConnected ||
      container.contains(active);
    if (focusDropped) {
      const fallbackIndex = Math.min(
        Math.max(0, focusStateRef.current.activeIndex),
        itemKeys.length - 1,
      );
      focusByIndex(fallbackIndex);
    }
  }, [containerRef, enabled, focusByIndex, itemKeySet, itemKeys, suspended]);

  const handleTVEvent = useCallback(
    (evt: TVEvent) => {
      if (evt.eventKeyAction === 1) return;
      if (!DPAD_DIRECTIONS.has(evt.eventType)) return;
      const direction = evt.eventType as DpadDirection;

      const container = containerRef.current;
      if (!container || !isVisible(container) || itemKeys.length === 0) {
        return;
      }
      if (hasActiveOverlay(container)) return;

      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const activeInGrid = Boolean(active && container.contains(active));
      const focusDroppedToBody = !active || active === document.body;

      if (!activeInGrid) {
        if (focusDroppedToBody && trapFocus) {
          const fallbackKey =
            focusStateRef.current.activeKey &&
            itemKeySet.has(focusStateRef.current.activeKey)
              ? focusStateRef.current.activeKey
              : itemKeys[0];
          if (focusElement(fallbackKey)) {
            noteXmbUserInput();
            playXmbCue("cursor", Boolean(evt.repeat));
            evt.preventDefault();
            evt.stopPropagation();
          }
        }
        return;
      }

      if (
        active &&
        (active.matches(EDITABLE_SELECTOR) ||
          active.isContentEditable ||
          active.closest('[data-inline-booklet="true"]'))
      ) {
        return;
      }

      const shifted = shiftFocus(direction, { repeat: Boolean(evt.repeat) });
      if (!shifted && trapFocus) {
        triggerTvEdgeHit(active, direction);
      }
      if (shifted || trapFocus) {
        evt.preventDefault();
        evt.stopPropagation();
      }
    },
    [containerRef, focusElement, itemKeySet, itemKeys, shiftFocus, trapFocus],
  );

  useTVEventHandler(handleTVEvent, {
    enabled: enabled && !suspended,
    capture: true,
  });

  return {
    focusStateRef,
    registerElement,
    focusElement,
    focusByIndex,
    shiftFocus,
    getAdjacentKey,
  };
}
