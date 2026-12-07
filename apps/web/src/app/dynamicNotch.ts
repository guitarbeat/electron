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
   Notch Registry & Metadata
   ========================================================================== */

/**
 * The five interactive frame notches anchored along the viewport border.
 * Only one notch may be expanded at a time.
 */
export const DYNAMIC_NOTCH_NAMES = [
  "search",
  "activities",
  "add",
  "settings",
  "profiles",
] as const;

export type NotchName = (typeof DYNAMIC_NOTCH_NAMES)[number];
export type NotchEdge = "top" | "bottom";

export interface NotchMetadata {
  readonly edge: NotchEdge;
  readonly staggerIndex: number;
  readonly pulseOnMovieSelect: boolean;
}

export const NOTCH_CONFIG: Readonly<Record<NotchName, NotchMetadata>> = {
  search: { edge: "top", staggerIndex: 0, pulseOnMovieSelect: true },
  activities: { edge: "top", staggerIndex: 1, pulseOnMovieSelect: true },
  add: { edge: "top", staggerIndex: 2, pulseOnMovieSelect: true },
  settings: { edge: "bottom", staggerIndex: 3, pulseOnMovieSelect: true },
  profiles: { edge: "bottom", staggerIndex: 4, pulseOnMovieSelect: false },
};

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
    host.dataset.notch ?? host.querySelector<HTMLElement>("[data-notch]")?.dataset.notch;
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
const DRAG_COMMIT_PX = 24;
const DRAG_CLAMP_MIN_PX = -72;
const DRAG_CLAMP_MAX_PX = 96;

/**
 * Provides pointer event handlers for `.dyn-notch__grip` handles, supporting both
 * click-to-toggle and live drag-to-expand/collapse gestures.
 */
export function useNotchGripDrag({
  edge,
  isOpen,
  onOpen,
  onClose,
  hostRef,
}: NotchGripOptions) {
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    moved: boolean;
    delta: number;
  } | null>(null);

  const clearDragStyle = useCallback(() => {
    withNotchTargets(hostRef?.current ?? null, (target) => {
      target.style.removeProperty("--dyn-drag-h");
      target.removeAttribute("data-dragging");
    });
  }, [hostRef]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation();
    dragStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      moved: false,
      delta: 0,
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
      const rawDy = event.clientY - state.startY;
      const directionalDelta = edge === "top" ? rawDy : -rawDy;

      if (Math.abs(directionalDelta) > DRAG_ACTIVATION_PX) {
        state.moved = true;
      }
      state.delta = directionalDelta;

      if (hostRef?.current && state.moved) {
        const clamped = Math.max(
          DRAG_CLAMP_MIN_PX,
          Math.min(DRAG_CLAMP_MAX_PX, directionalDelta),
        );
        const px = `${Math.round(clamped)}px`;
        withNotchTargets(hostRef.current, (target) => {
          target.setAttribute("data-dragging", "true");
          target.style.setProperty("--dyn-drag-h", px);
        });
      }
    },
    [edge, hostRef],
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
      event.preventDefault();
      event.stopPropagation();

      if (!isOpen && state.delta >= DRAG_COMMIT_PX) {
        playXmbSelect();
        onOpen();
      } else if (isOpen && state.delta <= -DRAG_COMMIT_PX) {
        playXmbCue("cancel");
        onClose();
      }
    },
    [clearDragStyle, isOpen, onClose, onOpen],
  );

  const onPointerCancel = useCallback(() => {
    dragStateRef.current = null;
    clearDragStyle();
  }, [clearDragStyle]);

  const onClick = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      event.stopPropagation();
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
