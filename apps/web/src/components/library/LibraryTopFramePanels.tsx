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
  onLaunchGame: (eventName: "open-quiz-experience" | "open-matchmaker-experience") => void;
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
      <TopFramePanel name="games">
        <section
          id="top-frame-games"
          className="frame-games-menu"
          data-notch-panel="activities"
          role="dialog"
          aria-label="Games"
        >
          <div className="frame-panel-heading">
            <h2>Games</h2>
            <div className="frame-panel-heading__actions">
              <SettingsSwitchButton onClick={onSwitchToSettings} />
              <button
                type="button"
                data-tv-close=""
                onClick={onCloseGames}
                aria-label="Close games"
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <ActivitiesTabSwitcher
            activeTab="games"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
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
                <span className="frame-games-menu__title">
                  Spin &amp; Match
                </span>
                <span className="frame-games-menu__desc">
                  Pick a movie with the wheel
                </span>
              </span>
            </button>
          </div>
        </section>
      </TopFramePanel>
    ) : null}

    {pickerOpen ? (
      <TopFramePanel name="picker">
        <section
          id="top-frame-movie-picker"
          className="frame-movie-picker"
          data-notch-panel="activities"
          role="dialog"
          aria-label="Movie picker"
        >
          <div className="frame-panel-heading">
            <h2>Spin &amp; Match</h2>
            <div className="frame-panel-heading__actions">
              <button
                type="button"
                className="frame-panel-heading__switch"
                onClick={onSelectGames}
                aria-label="Back to Games"
                title="Back to Games"
              >
                <span>Games</span>
              </button>
              <button
                type="button"
                data-tv-close=""
                onClick={onClosePicker}
                aria-label="Close movie picker"
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <ActivitiesTabSwitcher
            activeTab="games"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
          <React.Suspense
            fallback={<p role="status">Loading movie picker…</p>}
          >
            <MoviePickerPanel />
          </React.Suspense>
        </section>
      </TopFramePanel>
    ) : null}

    {messagesOpen ? (
      <TopFramePanel name="messages">
        <section
          id="top-frame-messages"
          className="frame-messages-panel"
          data-notch-panel="activities"
          role="dialog"
          aria-label="Messages"
        >
          <div className="frame-panel-heading">
            <h2>Messages</h2>
            <div className="frame-panel-heading__actions">
              <SettingsSwitchButton onClick={onSwitchToSettings} />
              <button
                type="button"
                data-tv-close=""
                onClick={onCloseMessages}
                aria-label="Close messages"
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <ActivitiesTabSwitcher
            activeTab="messages"
            onSelectGames={onSelectGames}
            onSelectMessages={onSelectMessages}
          />
          <React.Suspense fallback={<p role="status">Loading messages…</p>}>
            <MessageBoardPanel />
          </React.Suspense>
        </section>
      </TopFramePanel>
    ) : null}
  </>
);
