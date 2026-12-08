import React from "react";
import { useNotchContext } from "@/app/notchContextValue";
import { PixelNotchIcon } from "@/components/ui/PixelNotchIcons";
import { NotchShell } from "./NotchShell";
import type { ActivitiesNotchController } from "./useActivitiesNotch";

export interface ActivitiesNotchProps {
  controller: ActivitiesNotchController;
}

/**
 * Top-Center dynamic notch hosting the Games and Messages trigger buttons.
 */
export const ActivitiesNotch: React.FC<ActivitiesNotchProps> = ({
  controller,
}) => {
  const { getNotchPosition } = useNotchContext();
  const { edge } = getNotchPosition("activities");

  return (
    <NotchShell
      name="activities"
      isOpen={controller.isAnyOpen}
      onOpen={controller.selectGames}
      onClose={controller.closeAll}
      className={`y2k-command-dock__activities${controller.isAnyOpen ? " is-expanded" : ""}`}
      role="region"
      aria-label="Activities and messages"
    >
      <button
        ref={controller.gamesTriggerRef}
        type="button"
        className="frame-games-trigger"
        data-closes-settings
        data-notch-trigger={edge}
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
        data-notch-trigger={edge}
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
    </NotchShell>
  );
};
