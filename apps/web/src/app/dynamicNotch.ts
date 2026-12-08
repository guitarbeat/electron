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
import { playXmbCue, playXmbOpen, playXmbSelect } from "@/services/xmbAudio";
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

export interface NotchPosition {
  readonly edge: NotchEdge;
  readonly align: NotchAlign;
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
      }
    }

    // Fill any missing or colliding notches with their default or first open anchor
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
    const serialized: Record<string, NotchAnchorId> = {};
    for (const name of DYNAMIC_NOTCH_NAMES) {
      serialized[name] = toNotchAnchorId(positions[name]);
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

export interface NotchRepositionOptions {
  /** Notch ID being dragged to a new perimeter anchor. */
  name: NotchName;
  /** Repositioning is enabled while the notch is collapsed. */
  isOpen: boolean;
  /** Current anchor ID of this notch. */
  currentAnchor: NotchAnchorId;
  /** Ref to the host container element. */
  hostRef: RefObject<HTMLElement | null>;
  /** Called when drag starts, changes hovered anchor, or ends. */
  onDragStateChange: (
    state: { notch: NotchName; hoverAnchor: NotchAnchorId } | null,
  ) => void;
  /** Called when dropped onto a different perimeter anchor slot. */
  onCommitAnchor: (targetAnchor: NotchAnchorId) => void;
}

const REPOSITION_ACTIVATION_PX = 6;
const REPOSITION_EDGE_TOUCH_PX = 10;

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
 * Enables dragging any collapsed notch to reposition or swap it between any of
 * the 6 perimeter anchor slots (`top-left`, `top-center`, `top-right`,
 * `bottom-left`, `bottom-center`, `bottom-right`). Smoothly slides the real
 * frame notch body and its icon together as one fused unit—hugging the top and
 * bottom frame borders with live concave fillets and detaching cleanly when
 * pulled across the viewport.
 */
export function useNotchRepositionDrag({
  name,
  isOpen,
  currentAnchor,
  hostRef,
  onDragStateChange,
  onCommitAnchor,
}: NotchRepositionOptions): void {
  const callbacksRef = useRef({
    isOpen,
    currentAnchor,
    onDragStateChange,
    onCommitAnchor,
  });
  callbacksRef.current = {
    isOpen,
    currentAnchor,
    onDragStateChange,
    onCommitAnchor,
  };

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof window === "undefined") return;

    let active: {
      pointerId: number;
      startX: number;
      startY: number;
      originRect: DOMRect | null;
      bounds: FrameDragBounds;
      dragging: boolean;
      hoverAnchor: NotchAnchorId;
    } | null = null;

    const clearRepositionVisuals = () => {
      withNotchTargets(el, (target) => {
        target.removeAttribute("data-repositioning");
        target.removeAttribute("data-reposition-edge");
        target.removeAttribute("data-reposition-align");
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

      if (!active.dragging && Math.hypot(rawDx, rawDy) > REPOSITION_ACTIVATION_PX) {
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
        });
      }

      if (!active.dragging) return;
      event.preventDefault();

      let finalDx = rawDx;
      let finalDy = rawDy;
      let visualEdge: NotchEdge | "left" | "right" | "floating" = "floating";
      let visualAlign: NotchAlign = "center";

      const origin = active.originRect;
      if (origin) {
        const { vw, vh, frameLeft, frameRight, frameTop, frameBottom } =
          active.bounds;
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

        // Always move 1:1 with the pointer off any edge — never freeze or trap on an edge.
        // Only reflect live edge contact when physically touching one of the 4 frame borders.
        if (distTop <= REPOSITION_EDGE_TOUCH_PX) {
          visualEdge = "top";
          visualAlign =
            distLeft <= REPOSITION_EDGE_TOUCH_PX
              ? "left"
              : distRight <= REPOSITION_EDGE_TOUCH_PX
                ? "right"
                : "center";
        } else if (distBottom <= REPOSITION_EDGE_TOUCH_PX) {
          visualEdge = "bottom";
          visualAlign =
            distLeft <= REPOSITION_EDGE_TOUCH_PX
              ? "left"
              : distRight <= REPOSITION_EDGE_TOUCH_PX
                ? "right"
                : "center";
        } else if (distLeft <= REPOSITION_EDGE_TOUCH_PX) {
          visualEdge = "left";
          visualAlign = "center";
        } else if (distRight <= REPOSITION_EDGE_TOUCH_PX) {
          visualEdge = "right";
          visualAlign = "center";
        } else {
          visualEdge = "floating";
          visualAlign = "center";
        }

        finalDx = clampedLeft - origin.left;
        finalDy = clampedTop - origin.top;
      }

      const pxX = `${Math.round(finalDx)}px`;
      const pxY = `${Math.round(finalDy)}px`;
      withNotchTargets(el, (target) => {
        target.setAttribute("data-repositioning", "true");
        target.setAttribute("data-reposition-edge", visualEdge);
        target.setAttribute("data-reposition-align", visualAlign);
        target.style.setProperty("--dyn-reposition-x", pxX);
        target.style.setProperty("--dyn-reposition-y", pxY);
      });

      const nextAnchor = resolveNearestNotchAnchor(
        event.clientX,
        event.clientY,
      );
      if (nextAnchor !== active.hoverAnchor) {
        active.hoverAnchor = nextAnchor;
        callbacksRef.current.onDragStateChange({
          notch: name,
          hoverAnchor: nextAnchor,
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

      if (finished.hoverAnchor !== callbacksRef.current.currentAnchor) {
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
        startX: event.clientX,
        startY: event.clientY,
        originRect: null,
        bounds: measureFrameDragBounds(),
        dragging: false,
        hoverAnchor: callbacksRef.current.currentAnchor,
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
