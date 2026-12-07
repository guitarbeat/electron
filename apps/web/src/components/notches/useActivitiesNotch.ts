import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  openSettingsNotch,
  useExclusiveNotch,
  useNotchDismiss,
} from "@/app/dynamicNotch";

export type ActivitiesPanelKind = "games" | "picker" | "messages";

export interface ActivitiesNotchController {
  activePanel: ActivitiesPanelKind | null;
  gamesOpen: boolean;
  pickerOpen: boolean;
  messagesOpen: boolean;
  isAnyOpen: boolean;
  gamesTriggerRef: React.RefObject<HTMLButtonElement | null>;
  messagesTriggerRef: React.RefObject<HTMLButtonElement | null>;
  selectGames: () => void;
  selectPicker: () => void;
  selectMessages: () => void;
  toggleGames: () => void;
  toggleMessages: () => void;
  closeGames: () => void;
  closePicker: () => void;
  closeMessages: () => void;
  closeAll: () => void;
  launchGame: (
    eventName: "open-quiz-experience" | "open-matchmaker-experience",
  ) => void;
  switchToSettings: () => void;
}

/**
 * Manages the Top-Center Activities notch (Games, Spin & Match, Messages),
 * including exclusive notch coordination, Escape dismissal, focus restoration,
 * and global launch shortcut events.
 */
export function useActivitiesNotch(
  modalOpen: boolean,
  onTabSwitch: (direction: 1 | -1) => void,
): ActivitiesNotchController {
  const [activePanel, setActivePanel] = useState<ActivitiesPanelKind | null>(
    null,
  );
  const gamesTriggerRef = useRef<HTMLButtonElement>(null);
  const messagesTriggerRef = useRef<HTMLButtonElement>(null);

  const gamesOpen = activePanel === "games";
  const pickerOpen = activePanel === "picker";
  const messagesOpen = activePanel === "messages";
  const isAnyOpen = activePanel !== null;

  const focusGamesButton = useCallback(() => {
    window.requestAnimationFrame(() => {
      const trigger = gamesTriggerRef.current?.isConnected
        ? gamesTriggerRef.current
        : document.querySelector<HTMLElement>(
            ".y2k-command-dock .movie-wall-filters__trigger",
          );
      trigger?.focus({ preventScroll: true });
    });
  }, []);

  const focusMessagesButton = useCallback(() => {
    window.requestAnimationFrame(() => {
      const trigger =
        messagesTriggerRef.current?.isConnected &&
        messagesTriggerRef.current.offsetWidth > 0
          ? messagesTriggerRef.current
          : gamesTriggerRef.current?.isConnected
            ? gamesTriggerRef.current
            : document.querySelector<HTMLElement>(
                ".y2k-command-dock .movie-wall-filters__trigger",
              );
      trigger?.focus({ preventScroll: true });
    });
  }, []);

  const closeAll = useCallback(() => {
    setActivePanel(null);
  }, []);

  const closeGames = useCallback(() => {
    setActivePanel(null);
    focusGamesButton();
  }, [focusGamesButton]);

  const closePicker = useCallback(() => {
    setActivePanel(null);
    focusGamesButton();
  }, [focusGamesButton]);

  const closeMessages = useCallback(() => {
    setActivePanel(null);
    focusMessagesButton();
  }, [focusMessagesButton]);

  useExclusiveNotch("activities", isAnyOpen, closeAll);

  useNotchDismiss({
    isOpen: isAnyOpen,
    disabled: modalOpen,
    dismissOnOutsidePointer: false,
    dismissOnEscape: true,
    preventEscapeDefault: true,
    onDismiss: () => {
      if (activePanel === "messages") closeMessages();
      else if (activePanel === "picker") closePicker();
      else if (activePanel === "games") closeGames();
    },
  });

  useEffect(() => {
    const handleOpenMessages = () => setActivePanel("messages");
    const handleToggleMessages = () =>
      setActivePanel((current) => (current === "messages" ? null : "messages"));
    const handleOpenPicker = () => setActivePanel("picker");

    window.addEventListener("open-chat-experience", handleOpenMessages);
    window.addEventListener("open-messages-experience", handleOpenMessages);
    window.addEventListener("toggle-chat-panel", handleToggleMessages);
    window.addEventListener("open-picker-experience", handleOpenPicker);

    return () => {
      window.removeEventListener("open-chat-experience", handleOpenMessages);
      window.removeEventListener("open-messages-experience", handleOpenMessages);
      window.removeEventListener("toggle-chat-panel", handleToggleMessages);
      window.removeEventListener("open-picker-experience", handleOpenPicker);
    };
  }, []);

  const selectGames = useCallback(() => {
    if (activePanel === "messages") onTabSwitch(-1);
    setActivePanel("games");
  }, [activePanel, onTabSwitch]);

  const selectPicker = useCallback(() => {
    setActivePanel("picker");
  }, []);

  const selectMessages = useCallback(() => {
    if (activePanel === "games" || activePanel === "picker") onTabSwitch(1);
    setActivePanel("messages");
  }, [activePanel, onTabSwitch]);

  const toggleGames = useCallback(() => {
    if (activePanel === "games" || activePanel === "picker") {
      setActivePanel(null);
      return;
    }
    if (activePanel === "messages") onTabSwitch(-1);
    setActivePanel("games");
  }, [activePanel, onTabSwitch]);

  const toggleMessages = useCallback(() => {
    if (activePanel === "games" || activePanel === "picker") onTabSwitch(1);
    setActivePanel((current) => (current === "messages" ? null : "messages"));
  }, [activePanel, onTabSwitch]);

  const launchGame = useCallback(
    (eventName: "open-quiz-experience" | "open-matchmaker-experience") => {
      setActivePanel(null);
      window.dispatchEvent(new CustomEvent(eventName));
    },
    [],
  );

  const switchToSettings = useCallback(() => {
    setActivePanel(null);
    window.setTimeout(() => {
      openSettingsNotch();
    }, 0);
  }, []);

  return {
    activePanel,
    gamesOpen,
    pickerOpen,
    messagesOpen,
    isAnyOpen,
    gamesTriggerRef,
    messagesTriggerRef,
    selectGames,
    selectPicker,
    selectMessages,
    toggleGames,
    toggleMessages,
    closeGames,
    closePicker,
    closeMessages,
    closeAll,
    launchGame,
    switchToSettings,
  };
}
