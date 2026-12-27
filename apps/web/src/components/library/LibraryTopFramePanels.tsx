import React from "react";
import { ChevronRight } from "lucide-react";
import { FEATURE_COVER_ASSETS, SpinWheelArtIcon } from "@/branding";
import { burstConfetti } from "@/components/movies/movieWallUtils";
import { NotchPanel } from "@/components/notches";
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
  onSwitchToSettings?: () => void;
}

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
}) => {
  const focusFirstGameItem = React.useCallback(
    (element: HTMLButtonElement | null) => {
      // Menu pattern: first item takes focus when the menu opens,
      // so keyboard Enter launches it (also after reopening).
      // Keep the ref callback stable so re-renders while the menu is open
      // do not steal focus back from another item (e.g. Spin & Match).
      element?.focus({ preventScroll: true });
    },
    [],
  );

  return (
  <>
    {gamesOpen ? (
      <NotchPanel
        notch="activities"
        panelName="games"
        id="top-frame-games"
        className="frame-games-menu"
        title="Games"
        dialogLabel="Games"
        closeLabel="Close games"
        tabs={
          <ActivitiesTabSwitcher
            activeTab="games"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
        }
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
            ref={focusFirstGameItem}
            aria-haspopup="dialog"
            onClick={() => onLaunchGame("open-quiz-experience")}
          >
            <img
              className="frame-games-menu__art frame-games-menu__art--cover"
              src={FEATURE_COVER_ASSETS.quiz}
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
            <ChevronRight
              size={18}
              className="frame-games-menu__chevron"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className="frame-games-menu__item"
            aria-haspopup="dialog"
            onClick={() => onLaunchGame("open-matchmaker-experience")}
          >
            <img
              className="frame-games-menu__art frame-games-menu__art--cover"
              src={FEATURE_COVER_ASSETS.spin}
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
            <ChevronRight
              size={18}
              className="frame-games-menu__chevron"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className="frame-games-menu__item frame-games-menu__item--spin"
            onClick={(event) => {
              burstConfetti(event.currentTarget);
              onSelectPicker();
            }}
          >
            <SpinWheelArtIcon className="frame-games-menu__art frame-games-menu__art--wheel" />
            <span className="frame-games-menu__copy">
              <span className="frame-games-menu__title">Spin &amp; Match</span>
              <span className="frame-games-menu__desc">
                Pick a movie with the wheel
              </span>
            </span>
            <ChevronRight
              size={18}
              className="frame-games-menu__chevron"
              aria-hidden="true"
            />
          </button>
        </div>
      </NotchPanel>
    ) : null}

    {pickerOpen ? (
      <NotchPanel
        notch="activities"
        panelName="picker"
        id="top-frame-movie-picker"
        className="frame-movie-picker"
        title="Spin & Match"
        dialogLabel="Movie picker"
        closeLabel="Close movie picker"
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
        tabs={
          <ActivitiesTabSwitcher
            activeTab="games"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
        }
        onClose={onClosePicker}
      >
        <React.Suspense
          fallback={<p role="status">Loading movie picker…</p>}
        >
          <MoviePickerPanel />
        </React.Suspense>
      </NotchPanel>
    ) : null}

    {messagesOpen ? (
      <NotchPanel
        notch="activities"
        panelName="messages"
        id="top-frame-messages"
        className="frame-messages-panel"
        title="Messages"
        dialogLabel="Messages"
        closeLabel="Close messages"
        tabs={
          <ActivitiesTabSwitcher
            activeTab="messages"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
        }
        onClose={onCloseMessages}
      >
        <React.Suspense fallback={<p role="status">Loading messages…</p>}>
          <MessageBoardPanel />
        </React.Suspense>
      </NotchPanel>
    ) : null}
  </>
  );
};
