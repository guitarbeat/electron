import React, { useCallback, useRef } from "react";
import { AccountPinViewport } from "@/app/TopFramePanels";
import { collapseAllNotches } from "@/app/dynamicNotch";
import { useProfileSelection } from "@/app/providers";
import { ProfileMenu } from "@/components/ui";
import { DynamicNotchBackdrop } from "./DynamicNotchPrimitives";
import type { NotchMotionState } from "./useNotchMotion";

export interface ProfilesNotchProps {
  modalOpen: boolean;
  motionState: NotchMotionState;
}

/**
 * Bottom-Right dynamic notch hosting the Aaron & Electra account switcher and PIN viewport.
 */
export const ProfilesNotch: React.FC<ProfilesNotchProps> = ({
  modalOpen,
  motionState,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const { requestLogin, currentUser } = useProfileSelection();

  const handleOpenProfiles = useCallback(() => {
    if (currentUser) {
      const btn = document.querySelector<HTMLButtonElement>(
        `.profile-switcher-btn--${currentUser.toLowerCase()}`,
      );
      btn?.click();
    } else {
      requestLogin();
    }
  }, [currentUser, requestLogin]);

  return (
    <>
      <div
        ref={hostRef}
        className="frame-corner-profiles y2k-command-dock__profiles"
        role="region"
        aria-label="Account controls"
        inert={modalOpen}
      >
        <DynamicNotchBackdrop
          name="profiles"
          isOpen={false}
          onOpen={handleOpenProfiles}
          onClose={collapseAllNotches}
          hostRef={hostRef}
          motionState={motionState}
        />
        <ProfileMenu />
      </div>
      <AccountPinViewport />
    </>
  );
};
