import { useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "@/utils/browser";

export interface UseSwipeToDismissOptions {
  ref: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onDismiss: () => void;
  disabled?: boolean;
  thresholdPx?: number;
  velocityThreshold?: number;
}

const SWIPE_ACTIVATION_PX = 10;
const BLOCKED_SWIPE_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-swipe], .spin-wheel-container';

function hasScrolledAncestor(
  target: Element | null,
  boundary: HTMLElement,
): boolean {
  let cursor: Element | null = target;
  while (cursor && cursor !== boundary) {
    if (cursor instanceof HTMLElement && cursor.scrollTop > 1) {
      return true;
    }
    cursor = cursor.parentElement;
  }
  if (boundary.scrollTop > 1) {
    return true;
  }
  const nestedScroller = boundary.querySelector<HTMLElement>(
    ".top-frame-panels__content, .minigame-modal-content, .multi-notch-container",
  );
  if (nestedScroller && nestedScroller.scrollTop > 1 && nestedScroller.contains(target)) {
    return true;
  }
  return false;
}

/**
 * Adds downward swipe-to-dismiss touch/pointer follow-through to sheets, notch panels, and modals.
 * Respects vertical scroll containers (only activates from `[data-swipe-handle]` or when scrolled to top)
 * and ignores horizontal drag gestures so carousels and segmented controls stay responsive.
 */
export function useSwipeToDismiss({
  ref,
  isOpen,
  onDismiss,
  disabled = false,
  thresholdPx = 80,
  velocityThreshold = 0.42,
}: UseSwipeToDismissOptions): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const el = ref.current;
    if (!isOpen || disabled || !el || typeof window === "undefined") {
      if (el) {
        el.style.removeProperty("transform");
        el.style.removeProperty("opacity");
        el.style.removeProperty("transition");
        el.style.removeProperty("will-change");
        delete el.dataset.swipingDismiss;
      }
      return;
    }

    let snapBackTimer: number | null = null;
    let suppressTimer: number | null = null;
    let suppressClick = false;

    const clearInlineStyles = () => {
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
      el.style.removeProperty("transition");
      el.style.removeProperty("will-change");
      delete el.dataset.swipingDismiss;
    };

    const clearTimers = () => {
      if (snapBackTimer !== null) {
        window.clearTimeout(snapBackTimer);
        snapBackTimer = null;
      }
      if (suppressTimer !== null) {
        window.clearTimeout(suppressTimer);
        suppressTimer = null;
      }
    };

    let active: {
      pointerId: number;
      startX: number;
      startY: number;
      lastY: number;
      lastTime: number;
      vy: number;
      swiping: boolean;
    } | null = null;

    const stopWindowListeners = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };

    const snapBack = () => {
      if (prefersReducedMotion()) {
        clearInlineStyles();
        return;
      }
      el.style.transition =
        "transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
      delete el.dataset.swipingDismiss;
      snapBackTimer = window.setTimeout(() => {
        snapBackTimer = null;
        clearInlineStyles();
      }, 210);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const dx = event.clientX - active.startX;
      const dy = event.clientY - active.startY;

      if (!active.swiping) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (Math.hypot(dx, dy) < SWIPE_ACTIVATION_PX) return;

        // Abort if user is panning horizontally or scrolling upward
        if (dy <= 0 || absX > absY * 1.15) {
          active = null;
          stopWindowListeners();
          return;
        }

        active.swiping = true;
        el.dataset.swipingDismiss = "true";
        el.style.willChange = "transform, opacity";
        el.style.transition = "none";
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      const dt = Math.max(1, now - active.lastTime);
      const instVy = (event.clientY - active.lastY) / dt;
      active.vy = active.vy * 0.4 + instVy * 0.6;
      active.lastY = event.clientY;
      active.lastTime = now;

      const clampedDy = Math.max(0, dy);
      el.style.transform = `translate3d(0, ${Math.round(clampedDy)}px, 0)`;
      el.style.opacity = String(Math.max(0.5, 1 - clampedDy / 360));
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const finished = active;
      active = null;
      stopWindowListeners();

      if (!finished.swiping) return;

      const totalDy = Math.max(0, event.clientY - finished.startY);
      const sinceLastMove = performance.now() - finished.lastTime;
      const isFlick =
        sinceLastMove < 90 && totalDy >= 36 && finished.vy >= velocityThreshold;

      suppressClick = true;
      suppressTimer = window.setTimeout(() => {
        suppressClick = false;
        suppressTimer = null;
      }, 180);

      if (totalDy >= thresholdPx || isFlick) {
        clearInlineStyles();
        onDismissRef.current();
      } else {
        snapBack();
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (!active || event.pointerId !== active.pointerId) return;
      const wasSwiping = active.swiping;
      active = null;
      stopWindowListeners();
      if (wasSwiping) {
        snapBack();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(BLOCKED_SWIPE_SELECTOR)) return;

      const onHandle = Boolean(target?.closest("[data-swipe-handle]"));
      if (!onHandle && hasScrolledAncestor(target, el)) {
        return;
      }

      if (snapBackTimer !== null) {
        window.clearTimeout(snapBackTimer);
        snapBackTimer = null;
      }

      active = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: performance.now(),
        vy: 0,
        swiping: false,
      };
      window.addEventListener("pointermove", handlePointerMove, {
        passive: false,
      });
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerCancel);
    };

    const handleClickCapture = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (suppressTimer !== null) {
        window.clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      event.preventDefault();
      event.stopPropagation();
    };

    el.addEventListener("pointerdown", handlePointerDown);
    el.addEventListener("click", handleClickCapture, true);

    return () => {
      active = null;
      stopWindowListeners();
      clearTimers();
      clearInlineStyles();
      el.removeEventListener("pointerdown", handlePointerDown);
      el.removeEventListener("click", handleClickCapture, true);
    };
  }, [ref, isOpen, disabled, thresholdPx, velocityThreshold]);
}
