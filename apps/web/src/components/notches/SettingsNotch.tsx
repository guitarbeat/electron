import React, { useRef } from "react";
import { toggleSettingsNotch } from "@/app/dynamicNotch";
import { DynamicNotchBackdrop } from "./DynamicNotchPrimitives";
import type { NotchMotionState } from "./useNotchMotion";

export interface SettingsNotchProps {
  renderFilterSlot: (settings: React.ReactNode) => React.ReactNode;
  viewSlot?: React.ReactNode;
  soundSlot?: React.ReactNode;
  badgeSlot?: React.ReactNode;
  dimSlot?: React.ReactNode;
  onHostPointerDown?: () => void;
  onBeforeTriggerPointerDown?: () => void;
  motionState: NotchMotionState;
}

/**
 * Bottom-Left dynamic notch hosting the Settings & Filters deck trigger and grip.
 */
export const SettingsNotch: React.FC<SettingsNotchProps> = ({
  renderFilterSlot,
  viewSlot,
  soundSlot,
  badgeSlot,
  dimSlot,
  onHostPointerDown,
  onBeforeTriggerPointerDown,
  motionState,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={hostRef}
      className="y2k-command-dock__filters"
      onPointerDown={(event) => {
        onHostPointerDown?.();
        if (
          (event.target as Element | null)?.closest(
            ".movie-wall-filters__trigger",
          )
        ) {
          onBeforeTriggerPointerDown?.();
        }
      }}
    >
      <DynamicNotchBackdrop
        name="settings"
        isOpen={false}
        onOpen={toggleSettingsNotch}
        onClose={toggleSettingsNotch}
        hostRef={hostRef}
        motionState={motionState}
      />
      {renderFilterSlot(
        <div className="settings-menu__switches">
          {viewSlot}
          {soundSlot}
          {badgeSlot}
          {dimSlot}
        </div>,
      )}
    </div>
  );
};
