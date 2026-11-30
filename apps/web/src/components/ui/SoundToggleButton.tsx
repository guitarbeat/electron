import React, { useSyncExternalStore } from "react";
import { SoundOffIcon, SoundOnIcon } from "@/common/Icons";
import { useViewport } from "@/app/providerContexts";
import { useTopFrame } from "@/app/TopFramePanels";
import {
  currentXmbSoundsEnabled,
  setXmbSoundsEnabled,
  subscribeXmbSounds,
} from "@/services/xmbAudio";

/**
 * Floating workspace button that toggles UI interaction sounds on or off
 * and persists the preference in localStorage via xmbAudio.
 */
export const SoundToggleButton: React.FC = () => {
  const { isTv } = useViewport();
  const { modalOpen } = useTopFrame();
  const soundsOn = useSyncExternalStore(
    subscribeXmbSounds,
    () => currentXmbSoundsEnabled(isTv),
    () => false,
  );

  return (
    <button
      type="button"
      className={`workspace-sound-toggle${soundsOn ? " is-on" : ""}`}
      aria-pressed={soundsOn}
      aria-label={soundsOn ? "Turn UI sounds off" : "Turn UI sounds on"}
      title={
        soundsOn
          ? "Sound on — click to mute UI sounds"
          : "Sound off — click to enable UI sounds"
      }
      inert={modalOpen || undefined}
      onClick={() => setXmbSoundsEnabled(!soundsOn)}
    >
      <span className="workspace-sound-toggle__icon" aria-hidden="true">
        {soundsOn ? <SoundOnIcon size={17} /> : <SoundOffIcon size={17} />}
      </span>
      <span className="workspace-sound-toggle__label">
        {soundsOn ? "Sound on" : "Sound off"}
      </span>
    </button>
  );
};

export default SoundToggleButton;
