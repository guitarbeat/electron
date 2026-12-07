import React, { useRef } from "react";
import { PixelNotchIcon } from "@/components/ui/PixelNotchIcons";
import { DynamicNotchBackdrop } from "./DynamicNotchPrimitives";
import type { ActivitiesNotchController } from "./useActivitiesNotch";
import type { NotchMotionState } from "./useNotchMotion";

export interface ActivitiesNotchProps {
  controller: ActivitiesNotchController;
  motionState: NotchMotionState;
}

/**
 * Top-Center dynamic notch hosting the Games and Messages trigger buttons.
 */
export const ActivitiesNotch: React.FC<ActivitiesNotchProps> = ({
  controller,
  motionState,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={hostRef}
      className={`y2k-command-dock__activities${controller.isAnyOpen ? " is-expanded" : ""}`}
      role="region"
      aria-label="Activities and messages"
    >
      <DynamicNotchBackdrop
        name="activities"
        isOpen={controller.isAnyOpen}
        onOpen={controller.selectGames}
        onClose={controller.closeAll}
        hostRef={hostRef}
        motionState={motionState}
      />

      <button
        ref={controller.gamesTriggerRef}
        type="button"
        className="frame-games-trigger"
        data-closes-settings
        data-notch-trigger="top"
        data-notch-tip="Games"
        title="Games"
        aria-label="Games"
        aria-haspopup="dialog"
        aria-expanded={controller.gamesOpen || controller.pickerOpen}
        aria-controls={
          controller.pickerOpen ? "top-frame-movie-picker" : "top-frame-games"
        }
        onClick={controller.toggleGames}
      >
        <PixelNotchIcon name="clapper" className="frame-games-art" />
        <span>Games</span>
      </button>

      <button
        ref={controller.messagesTriggerRef}
        type="button"
        className="frame-messages-trigger"
        data-closes-settings
        data-notch-trigger="top"
        data-notch-tip="Messages"
        title="Messages"
        aria-label="Messages"
        aria-expanded={controller.messagesOpen}
        aria-controls="top-frame-messages"
        onClick={controller.toggleMessages}
      >
        <PixelNotchIcon name="message" className="frame-messages-art" />
        <span>Messages</span>
      </button>
    </div>
  );
};
