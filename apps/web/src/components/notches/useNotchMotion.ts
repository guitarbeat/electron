import { useEffect } from "react";
import {
  useNotchContext,
  type NotchMotionState,
  type TabSwitchPulse,
} from "@/app/notchContextValue";

export type { NotchMotionState, TabSwitchPulse };

/**
 * Thin compatibility hook delegating to the unified `NotchContext` motion state.
 * Optionally triggers a movie-selection settle pulse whenever `selectedMovieId` changes.
 */
export function useNotchMotion(
  selectedMovieId: string | null = null,
): NotchMotionState {
  const { motion } = useNotchContext();
  const { triggerMovieSelectPulse } = motion;

  useEffect(() => {
    if (!selectedMovieId) return;
    triggerMovieSelectPulse();
  }, [selectedMovieId, triggerMovieSelectPulse]);

  return motion;
}
