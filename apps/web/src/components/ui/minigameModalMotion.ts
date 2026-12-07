type BezierEase = readonly [number, number, number, number];

const SCALE_POP_EASE: BezierEase = [0.22, 1, 0.36, 1];
const CRT_EXIT_EASE: BezierEase = [0.4, 0, 1, 1];

export interface MinigameModalMotionOptions {
  reducedMotion: boolean;
  isMobile: boolean;
}

/**
 * Framer Motion variants for the MinigameModal backdrop overlay.
 */
export function createMinigameBackdropVariants(reducedMotion: boolean) {
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { duration: reducedMotion ? 0.01 : 0.2, ease: SCALE_POP_EASE },
    },
    exit: {
      opacity: 0,
      transition: { duration: reducedMotion ? 0.01 : 0.16, ease: CRT_EXIT_EASE },
    },
  };
}

/**
 * Framer Motion variants combining a Y2K CRT tube warm-up flicker
 * ("crt-flicker") with a crisp springy pop-in ("scale-pop") for MinigameModals.
 */
export function createMinigameModalVariants({
  reducedMotion,
  isMobile,
}: MinigameModalMotionOptions) {
  if (reducedMotion) {
    return {
      hidden: {
        opacity: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        y: 0,
      },
      visible: {
        opacity: 1,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        y: 0,
        transition: { duration: 0.01 },
      },
      exit: {
        opacity: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        y: 0,
        transition: { duration: 0.01 },
      },
    };
  }

  const enterY = isMobile ? 24 : 12;
  const exitY = isMobile ? 18 : 6;

  return {
    hidden: {
      opacity: 0,
      scale: 0.86,
      scaleX: 1.06,
      scaleY: 0.88,
      y: enterY,
      filter: "brightness(1.85) contrast(1.14)",
    },
    visible: {
      opacity: [0, 0.92, 0.38, 1, 0.74, 1],
      scale: [0.86, 1.035, 0.992, 1],
      scaleX: [1.06, 0.99, 1],
      scaleY: [0.88, 1.015, 1],
      y: 0,
      filter: [
        "brightness(1.85) contrast(1.14)",
        "brightness(1.3) contrast(1.06)",
        "brightness(0.92) contrast(1.02)",
        "brightness(1) contrast(1)",
      ],
      transition: {
        opacity: {
          duration: 0.36,
          times: [0, 0.16, 0.28, 0.44, 0.56, 1],
          ease: "linear" as const,
        },
        scale: {
          duration: 0.36,
          times: [0, 0.52, 0.78, 1],
          ease: SCALE_POP_EASE,
        },
        scaleX: {
          duration: 0.34,
          times: [0, 0.55, 1],
          ease: SCALE_POP_EASE,
        },
        scaleY: {
          duration: 0.34,
          times: [0, 0.55, 1],
          ease: SCALE_POP_EASE,
        },
        y: {
          duration: 0.32,
          ease: SCALE_POP_EASE,
        },
        filter: {
          duration: 0.36,
          times: [0, 0.28, 0.56, 1],
          ease: "easeOut" as const,
        },
      },
    },
    exit: {
      opacity: [1, 0.65, 0],
      scale: 0.92,
      scaleX: 1.04,
      scaleY: 0.88,
      y: exitY,
      filter: "brightness(1.35) contrast(1.08)",
      transition: {
        duration: 0.17,
        ease: CRT_EXIT_EASE,
      },
    },
  };
}

/**
 * Single-pass Y2K CRT phosphor scanline sweep played across the modal surface
 * on entrance.
 */
export const crtScanlineSweepVariants = {
  hidden: {
    y: "-110%",
    opacity: 0,
  },
  visible: {
    y: "120%",
    opacity: [0, 0.55, 0.25, 0],
    transition: {
      duration: 0.38,
      times: [0, 0.25, 0.7, 1],
      ease: SCALE_POP_EASE,
    },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.08 },
  },
};
