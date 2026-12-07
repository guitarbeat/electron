import { useCallback, useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import {
  NOTCH_CONFIG,
  NOTCH_EVENTS,
  type NotchName,
  type NotchTabChangeDetail,
} from "@/app/dynamicNotch";

export interface TabSwitchPulse {
  notch: NotchName | "";
  seq: number;
  direction: 1 | -1;
}

export interface NotchMotionState {
  shouldReduceMotion: boolean | null;
  movieSelectPulse: number;
  tabSwitchPulse: TabSwitchPulse;
  triggerMovieSelectPulse: () => void;
  triggerTabSwitchPulse: (notch: NotchName, direction: 1 | -1) => void;
  getNotchMotionProps: (name: NotchName) => Record<string, unknown>;
}

/**
 * Coordinates Framer Motion spring entrance, movie-selection pulse, and tab-switch
 * settling across all five dynamic frame notches while honoring `prefers-reduced-motion`.
 */
export function useNotchMotion(selectedMovieId: string | null = null): NotchMotionState {
  const shouldReduceMotion = useReducedMotion();
  const [movieSelectPulse, setMovieSelectPulse] = useState(0);
  const [tabSwitchPulse, setTabSwitchPulse] = useState<TabSwitchPulse>({
    notch: "",
    seq: 0,
    direction: 1,
  });

  const triggerMovieSelectPulse = useCallback(() => {
    setMovieSelectPulse((prev) => prev + 1);
  }, []);

  const triggerTabSwitchPulse = useCallback(
    (notch: NotchName, direction: 1 | -1) => {
      setTabSwitchPulse((prev) => ({
        notch,
        seq: prev.seq + 1,
        direction,
      }));
    },
    [],
  );

  useEffect(() => {
    if (!selectedMovieId) return;
    setMovieSelectPulse((prev) => prev + 1);
  }, [selectedMovieId]);

  useEffect(() => {
    const handleMovieSelected = () => {
      setMovieSelectPulse((prev) => prev + 1);
    };
    const handleTabChange = (event: Event) => {
      const detail = (event as CustomEvent<Partial<NotchTabChangeDetail>>).detail;
      setTabSwitchPulse((prev) => ({
        notch: detail?.notch ?? "settings",
        seq: prev.seq + 1,
        direction: detail?.direction ?? 1,
      }));
    };

    window.addEventListener(NOTCH_EVENTS.movieSelected, handleMovieSelected);
    window.addEventListener(NOTCH_EVENTS.tabChange, handleTabChange);
    return () => {
      window.removeEventListener(NOTCH_EVENTS.movieSelected, handleMovieSelected);
      window.removeEventListener(NOTCH_EVENTS.tabChange, handleTabChange);
    };
  }, []);

  const getNotchMotionProps = useCallback(
    (name: NotchName) => {
      const { edge, staggerIndex, pulseOnMovieSelect } = NOTCH_CONFIG[name];

      if (shouldReduceMotion) {
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          transition: { duration: 0.14 },
        };
      }

      const dirY = edge === "top" ? -6 : 6;
      // Keep `animate` a plain steady target object (never inline keyframe arrays) so
      // unrelated state updates or closing any notch never re-trigger motion on siblings.
      if (
        !pulseOnMovieSelect ||
        (tabSwitchPulse.seq > 0 && tabSwitchPulse.notch === name)
      ) {
        return {
          initial: false as const,
          animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
          transition: { duration: 0.2 },
        };
      }

      if (movieSelectPulse > 0) {
        return {
          initial: {
            opacity: 1,
            y: dirY * 0.45,
            scaleY: 0.96,
            scaleX: 0.985,
          },
          animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
          transition: {
            duration: 0.32,
            ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
            delay: staggerIndex * 0.02,
          },
        };
      }

      return {
        initial: { opacity: 0, y: dirY, scaleY: 0.94, scaleX: 0.98 },
        animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
        transition: {
          type: "spring" as const,
          stiffness: 380,
          damping: 30,
          mass: 0.65,
          delay: staggerIndex * 0.025,
        },
      };
    },
    [movieSelectPulse, shouldReduceMotion, tabSwitchPulse],
  );

  return {
    shouldReduceMotion,
    movieSelectPulse,
    tabSwitchPulse,
    triggerMovieSelectPulse,
    triggerTabSwitchPulse,
    getNotchMotionProps,
  };
}
