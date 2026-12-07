import { useCallback } from "react";
import { playXmbCue } from "@/services/xmbAudio";

/**
 * UI interaction sound hook backed by the shared XMB audio engine.
 * Cues only play when the persisted sound preference is enabled.
 */

const playCursorCue = () => playXmbCue("cursor");
const playConfirmCue = () => playXmbCue("confirm");
const playCancelCue = () => playXmbCue("cancel");
const playKeypadCue = (key?: number | string) =>
  playXmbCue(key === "del" ? "cancel" : "cursor");

export const useAudio = () => {
  const playTone = useCallback(
    (
      _frequency: number,
      _endFrequency: number | null = null,
      _type: OscillatorType = "sine",
      _duration?: number,
      _volume?: number,
      _attackTime?: number,
    ) => {},
    [],
  );

  return {
    playTone,
    playClick: playCursorCue,
    playPop: playCancelCue,
    playSwitch: playCursorCue,
    playSuccess: playConfirmCue,
    playError: playCancelCue,
    playKeypad: playKeypadCue,
  };
};
