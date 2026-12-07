import { MAIN_TABS, type MainTab } from "../shared/types.ts";
import { isLibraryWorkspaceTab } from "../utils/browser.ts";

export type WorkspaceSlideDirection = 1 | -1;

type BezierEase = readonly [number, number, number, number];

const Y2K_SLIDE_ENTER_EASE: BezierEase = [0.22, 1, 0.36, 1];
const Y2K_SLIDE_EXIT_EASE: BezierEase = [0.4, 0, 1, 1];

export interface WorkspaceTransitionOptions {
  reducedMotion: boolean;
  isMobile: boolean;
}

/**
 * Canonical workspace surface key used by AnimatePresence so shared library
 * views ("movies" / "places") don't remount unnecessarily while genuine tab
 * transitions animate cleanly.
 */
export function getWorkspaceTabKey(tab: MainTab): string {
  return isLibraryWorkspaceTab(tab) ? "movies" : tab;
}

/**
 * Resolve horizontal slide direction from tab order in MAIN_TABS.
 * Moving forward slides new content in from the right (+1); moving back slides
 * new content in from the left (-1).
 */
export function getWorkspaceTabDirection(
  fromTab: MainTab,
  toTab: MainTab,
): WorkspaceSlideDirection {
  const fromIndex = MAIN_TABS.indexOf(fromTab);
  const toIndex = MAIN_TABS.indexOf(toTab);
  if (fromIndex === -1 || toIndex === -1 || toIndex >= fromIndex) {
    return 1;
  }
  return -1;
}

/**
 * Build Framer Motion variants for Y2K-inspired workspace slide transitions.
 * Settled center state uses identity transform values (x: 0, scale: 1) so
 * Framer Motion restores `transform: none` and fixed-position notches stay
 * anchored to the viewport.
 */
export function createWorkspaceTabVariants({
  reducedMotion,
  isMobile,
}: WorkspaceTransitionOptions) {
  if (reducedMotion) {
    return {
      enter: () => ({
        opacity: 0,
        x: 0,
        scale: 1,
      }),
      center: {
        opacity: 1,
        x: 0,
        scale: 1,
        transition: { duration: 0.01 },
      },
      exit: () => ({
        opacity: 0,
        x: 0,
        scale: 1,
        transition: { duration: 0.01 },
      }),
    };
  }

  const enterOffset = isMobile ? 28 : 56;
  const exitOffset = Math.round(enterOffset * 0.72);

  return {
    enter: (direction: WorkspaceSlideDirection = 1) => ({
      opacity: 0,
      x: direction * enterOffset,
      scale: 0.985,
    }),
    center: {
      opacity: 1,
      x: 0,
      scale: 1,
      transition: {
        x: { duration: 0.3, ease: Y2K_SLIDE_ENTER_EASE },
        scale: { duration: 0.3, ease: Y2K_SLIDE_ENTER_EASE },
        opacity: { duration: 0.22, ease: Y2K_SLIDE_ENTER_EASE },
      },
    },
    exit: (direction: WorkspaceSlideDirection = 1) => ({
      opacity: 0,
      x: -direction * exitOffset,
      scale: 0.985,
      transition: {
        x: { duration: 0.18, ease: Y2K_SLIDE_EXIT_EASE },
        scale: { duration: 0.18, ease: Y2K_SLIDE_EXIT_EASE },
        opacity: { duration: 0.15, ease: Y2K_SLIDE_EXIT_EASE },
      },
    }),
  };
}
