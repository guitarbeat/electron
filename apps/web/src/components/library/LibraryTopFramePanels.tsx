import React from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { TopFramePanel } from "@/app/TopFramePanels";
import { burstConfetti } from "@/components/movies/movieWallUtils";
import { PixelNotchIcon } from "@/components/ui/PixelNotchIcons";
import { lazyWithRetry } from "@/utils/lazyWithRetry";

const MoviePickerPanel = lazyWithRetry(
  () => import("@/components/spin-wheel/SpinWheelGame"),
);
const MessageBoardPanel = lazyWithRetry(() =>
  import("@/components/messages").then((m) => ({ default: m.MessageBoard })),
);

export interface LibraryTopFramePanelsProps {
  gamesOpen: boolean;
  pickerOpen: boolean;
  messagesOpen: boolean;
  onSelectGames: () => void;
  onSelectPicker: () => void;
  onSelectMessages: () => void;
  onCloseGames: () => void;
  onClosePicker: () => void;
  onCloseMessages: () => void;
  onLaunchGame: (
    eventName: "open-quiz-experience" | "open-matchmaker-experience",
  ) => void;
  onSwitchToSettings: () => void;
}

const SettingsSwitchButton: React.FC<{ onClick: () => void }> = ({
  onClick,
}) => (
  <button
    type="button"
    className="frame-panel-heading__switch"
    onClick={onClick}
    aria-label="Switch to Settings"
    title="Switch back to Settings"
  >
    <SlidersHorizontal size={14} aria-hidden="true" />
    <span>Settings</span>
  </button>
);

const ActivitiesTabSwitcher: React.FC<{
  activeTab: "games" | "messages";
  onSelectGames: () => void;
  onSelectMessages: () => void;
}> = ({ activeTab, onSelectGames, onSelectMessages }) => (
  <div
    className="frame-activities-tabs"
    role="tablist"
    aria-label="Switch activity"
  >
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === "games"}
      className="frame-activities-tabs__tab"
      onClick={onSelectGames}
    >
      Games
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === "messages"}
      className="frame-activities-tabs__tab"
      onClick={onSelectMessages}
    >
      Messages
    </button>
  </div>
);

interface ActivitiesFrameDialogProps {
  panelName: string;
  id: string;
  className: string;
  title: string;
  dialogLabel: string;
  closeLabel: string;
  activeTab: "games" | "messages";
  headerAction: React.ReactNode;
  onSelectGames: () => void;
  onSelectMessages: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

const ActivitiesFrameDialog: React.FC<ActivitiesFrameDialogProps> = ({
  panelName,
  id,
  className,
  title,
  dialogLabel,
  closeLabel,
  activeTab,
  headerAction,
  onSelectGames,
  onSelectMessages,
  onClose,
  children,
}) => (
  <TopFramePanel name={panelName}>
    <section
      id={id}
      className={className}
      data-notch-panel="activities"
      role="dialog"
      aria-label={dialogLabel}
    >
      <div className="frame-panel-heading">
        <h2>{title}</h2>
        <div className="frame-panel-heading__actions">
          {headerAction}
          <button
            type="button"
            data-tv-close=""
            onClick={onClose}
            aria-label={closeLabel}
          >
            <X size={20} />
          </button>
        </div>
      </div>
      <ActivitiesTabSwitcher
        activeTab={activeTab}
        onSelectGames={onSelectGames}
        onSelectMessages={onSelectMessages}
      />
      {children}
    </section>
  </TopFramePanel>
);

export const LibraryTopFramePanels: React.FC<LibraryTopFramePanelsProps> = ({
  gamesOpen,
  pickerOpen,
  messagesOpen,
  onSelectGames,
  onSelectPicker,
  onSelectMessages,
  onCloseGames,
  onClosePicker,
  onCloseMessages,
  onLaunchGame,
  onSwitchToSettings,
}) => (
  <>
    {gamesOpen ? (
      <ActivitiesFrameDialog
        panelName="games"
        id="top-frame-games"
        className="frame-games-menu"
        title="Games"
        dialogLabel="Games"
        closeLabel="Close games"
        activeTab="games"
        headerAction={<SettingsSwitchButton onClick={onSwitchToSettings} />}
        onSelectGames={onSelectGames}
        onSelectMessages={onSelectMessages}
        onClose={onCloseGames}
      >
        <div
          className="frame-games-menu__list"
          role="group"
          aria-label="Choose a game"
        >
          <button
            type="button"
            className="frame-games-menu__item"
            data-tv-autofocus=""
            aria-haspopup="dialog"
            onClick={() => onLaunchGame("open-quiz-experience")}
          >
            <img
              className="frame-games-menu__art frame-games-menu__art--cover"
              src="/movie-quiz-cover.svg"
              alt=""
              aria-hidden="true"
              width={400}
              height={600}
              draggable={false}
            />
            <span className="frame-games-menu__copy">
              <span className="frame-games-menu__title">
                Compatibility Quiz
              </span>
              <span className="frame-games-menu__desc">
                Which movie character are you?
              </span>
            </span>
          </button>

          <button
            type="button"
            className="frame-games-menu__item"
            aria-haspopup="dialog"
            onClick={() => onLaunchGame("open-matchmaker-experience")}
          >
            <img
              className="frame-games-menu__art frame-games-menu__art--cover"
              src="/movie-spin-cover.svg"
              alt=""
              aria-hidden="true"
              width={400}
              height={600}
              draggable={false}
            />
            <span className="frame-games-menu__copy">
              <span className="frame-games-menu__title">Matchmaker</span>
              <span className="frame-games-menu__desc">
                Swipe &amp; match watchlist picks
              </span>
            </span>
          </button>

          <button
            type="button"
            className="frame-games-menu__item frame-games-menu__item--spin"
            onClick={(event) => {
              burstConfetti(event.currentTarget);
              onSelectPicker();
            }}
          >
            <PixelNotchIcon
              name="clapper"
              className="frame-games-menu__art"
            />
            <span className="frame-games-menu__copy">
              <span className="frame-games-menu__title">Spin &amp; Match</span>
              <span className="frame-games-menu__desc">
                Pick a movie with the wheel
              </span>
            </span>
          </button>
        </div>
      </ActivitiesFrameDialog>
    ) : null}

    {pickerOpen ? (
      <ActivitiesFrameDialog
        panelName="picker"
        id="top-frame-movie-picker"
        className="frame-movie-picker"
        title="Spin & Match"
        dialogLabel="Movie picker"
        closeLabel="Close movie picker"
        activeTab="games"
        headerAction={
          <button
            type="button"
            className="frame-panel-heading__switch"
            onClick={onSelectGames}
            aria-label="Back to Games"
            title="Back to Games"
          >
            <span>Games</span>
          </button>
        }
        onSelectGames={onSelectGames}
        onSelectMessages={onSelectMessages}
        onClose={onClosePicker}
      >
        <React.Suspense
          fallback={<p role="status">Loading movie picker…</p>}
        >
          <MoviePickerPanel />
        </React.Suspense>
      </ActivitiesFrameDialog>
    ) : null}

    {messagesOpen ? (
      <ActivitiesFrameDialog
        panelName="messages"
        id="top-frame-messages"
        className="frame-messages-panel"
        title="Messages"
        dialogLabel="Messages"
        closeLabel="Close messages"
        activeTab="messages"
        headerAction={<SettingsSwitchButton onClick={onSwitchToSettings} />}
        onSelectGames={onSelectGames}
        onSelectMessages={onSelectMessages}
        onClose={onCloseMessages}
      >
        <React.Suspense fallback={<p role="status">Loading messages…</p>}>
          <MessageBoardPanel />
        </React.Suspense>
      </ActivitiesFrameDialog>
    ) : null}
  </>
);
