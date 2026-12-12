import React from "react";
import { ChevronRight } from "lucide-react";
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

const SpinWheelArtIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 48 48"
    width={40}
    height={40}
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    <rect width="48" height="48" rx="10" fill="#171226" />
    <circle cx="24" cy="25.5" r="17.5" fill="#1e1633" stroke="#f5c451" strokeWidth="2.4" />
    <path d="M24 25.5 L24 9.5 A16 16 0 0 1 35.3 14.2 Z" fill="#ec4899" />
    <path d="M24 25.5 L35.3 14.2 A16 16 0 0 1 40 25.5 Z" fill="#8b5cf6" />
    <path d="M24 25.5 L40 25.5 A16 16 0 0 1 35.3 36.8 Z" fill="#0ea5e9" />
    <path d="M24 25.5 L35.3 36.8 A16 16 0 0 1 24 41.5 Z" fill="#f43f5e" />
    <path d="M24 25.5 L24 41.5 A16 16 0 0 1 12.7 36.8 Z" fill="#f59e0b" />
    <path d="M24 25.5 L12.7 36.8 A16 16 0 0 1 8 25.5 Z" fill="#10b981" />
    <path d="M24 25.5 L8 25.5 A16 16 0 0 1 12.7 14.2 Z" fill="#6366f1" />
    <path d="M24 25.5 L12.7 14.2 A16 16 0 0 1 24 9.5 Z" fill="#fb7185" />
    <g stroke="#fff8e1" strokeWidth="1" strokeOpacity="0.65">
      <line x1="24" y1="9.5" x2="24" y2="41.5" />
      <line x1="8" y1="25.5" x2="40" y2="25.5" />
      <line x1="12.7" y1="14.2" x2="35.3" y2="36.8" />
      <line x1="35.3" y1="14.2" x2="12.7" y2="36.8" />
    </g>
    <circle cx="24" cy="25.5" r="5.2" fill="#171226" stroke="#f5c451" strokeWidth="1.8" />
    <circle cx="24" cy="25.5" r="2.2" fill="#fef08a" />
    <polygon points="24,13.5 19.6,5.5 28.4,5.5" fill="#fef08a" stroke="#92400e" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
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
}) => (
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
