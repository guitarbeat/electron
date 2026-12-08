import React from "react";
import { toggleSettingsNotch } from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";
import { NotchShell } from "./NotchShell";

export interface SettingsNotchProps {
  renderFilterSlot: (settings: React.ReactNode) => React.ReactNode;
  viewSlot?: React.ReactNode;
  soundSlot?: React.ReactNode;
  badgeSlot?: React.ReactNode;
  dimSlot?: React.ReactNode;
  onHostPointerDown?: () => void;
  onBeforeTriggerPointerDown?: () => void;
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
}) => {
  const { activeNotch, closeNotch } = useNotchContext();
  const isOpen = activeNotch === "settings";

  return (
    <NotchShell
      name="settings"
      isOpen={isOpen}
      onOpen={toggleSettingsNotch}
      onClose={() => closeNotch("settings")}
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
      {renderFilterSlot(
        <div className="settings-menu__switches">
          {viewSlot}
          {soundSlot}
          {badgeSlot}
          {dimSlot}
        </div>,
      )}
    </NotchShell>
  );
};
