/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { playXmbCue, playXmbSelect } from "@/services/xmbAudio";
import type {
  Movie,
  User,
  MovieSuggestion,
  MoviesViewProps,
} from "@/shared/types";
import {
  buildCollectionSections,
  compareCreatedAtDesc,
  compareStringsAlpha,
  type CollectionSections,
  formatMemoryTimestamp,
  resolvePosterUrl,
} from "@/utils";
import { useViewport } from "@/app/providerContexts";
import { useProfileSelection } from "@/app/providers";
import { useMediaQuery } from "@/hooks";
import { getCachedPosterUrlSync } from "@/services/posterCache";
import { getCachedObjectUrlSync } from "@/utils/media";
import {
  getListEnterSelectionIndex,
  getNextListIndex,
} from "@/components/ui/uiUtils";
import {
  StremioButton,
  YoutubeButton,
  CardActionButton,
  PageFlip,
  type PageFlipLeaf,
  type BentoSortChipConfig,
} from "@/components/ui";
import {
  CheckIcon,
  FilmIcon,
  EditIcon,
  PlayIcon,
  StarIcon,
  TvIcon,
} from "@/common/Icons";
import type { MovieAutocompleteResult } from "@/services/metadata";
import { isTvSeriesItem } from "./movieWallUtils";

/* -------------------------------------------------------------------------- */
/*                               Domain Constants                             */
/* -------------------------------------------------------------------------- */

export const MAX_MOVIE_NOTE_LENGTH = 500;
export const MAX_RECOMMENDATION_REASON_LENGTH = 150;
export const MAX_GUEST_SUGGESTER_NAME_LENGTH = 30;

export const MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH = 2;
export const MOVIE_AUTOCOMPLETE_DEBOUNCE_MS = 75;

export const MOVIE_SCROLL_DECK_MAX_DESKTOP = 24;
export const MOVIE_SCROLL_DECK_MAX_MOBILE = 16;

const STORAGE_KEY = "movie-watch.movies.browseLayout";
const USERS: User[] = ["Aaron", "Electra"];

export const MOVIE_SECTION_IDS = {
  incoming: "movies-section-incoming",
  queue: "movies-section-queue",
  completed: "movies-section-watched",
};

export const MOVIE_SORTS: BentoSortChipConfig[] = [
  { value: "recent", label: "🕐 Recent" },
  { value: "alpha", label: "A→Z" },
  { value: "rating", label: "★ Rating" },
];

export const MOVIE_BROWSE_LAYOUTS: Array<{
  value: MovieBrowseLayout;
  label: string;
}> = [
  { value: "grid", label: "⊞ Grid" },
  { value: "scroll", label: "↕ Scroll" },
];

/* -------------------------------------------------------------------------- */
/*                              Type Definitions                              */
/* -------------------------------------------------------------------------- */

export type MovieBrowseLayout = "grid" | "scroll";
export type MovieSortOrder = "recent" | "alpha" | "rating";
export type MediaTypeFilter = "all" | "movie" | "series";
export type MovieSections = CollectionSections<Movie, MovieSuggestion>;

export interface MovieActionState {
  isGuest: boolean;
  watchedByCurrentUser: boolean;
  showActionRail: boolean;
  showWatchedAction: boolean;
  primaryActionLabel: string;
  primaryActionCompactLabel: string;
  primaryActionAriaLabel: string | null;
}

export interface MovieTransitionOrigin {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface MovieBodyActions {
  toggleWatched: (id: string, targetUser?: User | "Both") => void | unknown;
  editMovie: (
    id: string,
    updates: {
      title: string;
      customPosterUrl?: string;
      mediaType?: "movie" | "series";
      category?: string;
    },
  ) => void | unknown;
}

export interface MovieSectionIds {
  incoming?: string;
  queue?: string;
  completed?: string;
}

export type MoviesWorkspaceViewProps = MoviesViewProps & {
  posterPlaceCards?: React.ReactNode[];
  isInteractionStatic?: boolean;
};

/* -------------------------------------------------------------------------- */
/*                          Autocomplete & Query Helpers                      */
/* -------------------------------------------------------------------------- */

export const normalizeMovieAutocompleteQuery = (value: string): string =>
  value.trim().toLowerCase();

export const shouldFetchMovieAutocomplete = (
  query: string,
  selectedResult: MovieAutocompleteResult | null,
): boolean => {
  const normalizedQuery = normalizeMovieAutocompleteQuery(query);
  if (normalizedQuery.length < MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH) {
    return false;
  }

  if (!selectedResult) {
    return true;
  }

  return (
    normalizeMovieAutocompleteQuery(selectedResult.title) !== normalizedQuery
  );
};

export const shouldClearSelectedMovieResult = (
  query: string,
  selectedResult: MovieAutocompleteResult | null,
): boolean => {
  if (!selectedResult) {
    return false;
  }

  return (
    normalizeMovieAutocompleteQuery(query) !==
    normalizeMovieAutocompleteQuery(selectedResult.title)
  );
};

export const hasStoredMovieAutocompleteFeedback = (
  query: string,
  cachedQuery: string,
  resultCount: number,
  error: string | null,
): boolean => {
  const normalizedQuery = normalizeMovieAutocompleteQuery(query);
  if (normalizedQuery.length < MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH) {
    return false;
  }

  return normalizedQuery === cachedQuery && (resultCount > 0 || error !== null);
};

export const getMovieAutocompleteEnterSelectionIndex =
  getListEnterSelectionIndex;

export const getNextMovieAutocompleteIndex = getNextListIndex;

/* -------------------------------------------------------------------------- */
/*                          Browse Layout & Storage Helpers                   */
/* -------------------------------------------------------------------------- */

export const movieScrollDeckMax = (isMobile: boolean): number =>
  isMobile ? MOVIE_SCROLL_DECK_MAX_MOBILE : MOVIE_SCROLL_DECK_MAX_DESKTOP;

export const shouldUseMovieScrollDeck = (
  movieCount: number,
  browseLayout: MovieBrowseLayout,
  isMobile: boolean,
): boolean =>
  browseLayout === "scroll" &&
  movieCount >= 2 &&
  movieCount <= movieScrollDeckMax(isMobile);

export const readMovieBrowseLayout = (): MovieBrowseLayout => {
  if (typeof window === "undefined") {
    return "grid";
  }

  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "scroll" || stored === "grid") {
    return stored;
  }

  return "grid";
};

export const writeMovieBrowseLayout = (layout: MovieBrowseLayout): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, layout);
};

/* -------------------------------------------------------------------------- */
/*                       Sorting, Filtering & Media Utilities                 */
/* -------------------------------------------------------------------------- */

function parseImdbRating(rating: string | undefined): number {
  return parseFloat(rating ?? "0") || 0;
}

function sortMovies(movies: Movie[], sortOrder: MovieSortOrder): Movie[] {
  const sorted = [...movies];
  switch (sortOrder) {
    case "alpha":
      return sorted.sort((a, b) => compareStringsAlpha(a.title, b.title));
    case "rating":
      return sorted.sort(
        (a, b) => parseImdbRating(b.imdbRating) - parseImdbRating(a.imdbRating),
      );
    case "recent":
    default:
      return sorted.sort(compareCreatedAtDesc);
  }
}

export const getAllMovies = (sections: MovieSections): Movie[] => [
  ...sections.queue,
  ...sections.completed,
];

export const buildMovieSections = (
  movies: Movie[],
  pendingSuggestions: MovieSuggestion[],
  sortOrder: MovieSortOrder = "recent",
): MovieSections => {
  const sorted = sortMovies(movies, sortOrder);
  return buildCollectionSections(
    sorted,
    pendingSuggestions,
    (movie) => movie.watchedBy.length === 2,
  );
};

/**
 * Robustly detects whether a movie record is a TV Series.
 * Checks mediaType, category, runtime (seasons/episodes), year ranges, and genre hints.
 */
export const isTvSeries = (movie: Partial<Movie>): boolean => isTvSeriesItem(movie);

export const getMediaType = (movie: Partial<Movie>): "movie" | "series" =>
  isTvSeries(movie) ? "series" : "movie";

export const filterMoviesByMediaType = (
  movies: Movie[],
  filter: MediaTypeFilter,
): Movie[] => {
  if (filter === "all") return movies;
  return movies.filter((m) =>
    filter === "series" ? isTvSeries(m) : !isTvSeries(m),
  );
};

/* -------------------------------------------------------------------------- */
/*                         Action & Status Resolvers                          */
/* -------------------------------------------------------------------------- */

interface GetMovieActionStateParams {
  movie: Movie;
  currentUser: User | null;
}

export const getMovieActionState = ({
  movie,
  currentUser,
}: GetMovieActionStateParams): MovieActionState => {
  const isGuest = !currentUser;
  const watchedByCurrentUser = currentUser
    ? movie.watchedBy.includes(currentUser)
    : false;
  const showWatchedAction = Boolean(currentUser);
  const showActionRail = showWatchedAction;

  let primaryActionAriaLabel: string | null = null;
  if (showWatchedAction) {
    primaryActionAriaLabel = watchedByCurrentUser
      ? `Mark "${movie.title}" as unwatched`
      : `Mark "${movie.title}" as watched`;
  }

  return {
    isGuest,
    watchedByCurrentUser,
    showActionRail,
    showWatchedAction,
    primaryActionLabel: watchedByCurrentUser ? "Watched" : "Mark watched",
    primaryActionCompactLabel: watchedByCurrentUser ? "Watched" : "Watch",
    primaryActionAriaLabel,
  };
};

export const getMovieWatchStatus = (movie: Movie) => {
  if (movie.watchedBy.length === USERS.length) {
    return {
      label: "Seen together",
      title: "Already a shared watch",
      detail: "You both marked this watched already.",
    };
  }
  if (movie.watchedBy.length === 1) {
    const watcher = movie.watchedBy[0];
    const remaining = USERS.find((user) => !movie.watchedBy.includes(user));
    return {
      label: `${watcher} watched`,
      title: `${watcher} is ahead on this one`,
      detail: remaining
        ? `${remaining} still has this waiting in the queue.`
        : "One watch logged so far.",
    };
  }
  if ((movie.watchingBy?.length ?? 0) > 0) {
    const names = movie.watchingBy?.join(" & ");
    return {
      label: `${names} watching`,
      title: "In progress",
      detail: `${names} started this one but has not finished it yet.`,
    };
  }
  return {
    label: "Still queued",
    title: "Still sitting in the lineup",
    detail: `${movie.addedBy} queued it for a future night.`,
  };
};

export const clampMovieTransitionOrigin = (
  origin: MovieTransitionOrigin | null,
) =>
  origin
    ? {
        top: `${origin.top}px`,
        left: `${origin.left}px`,
        width: `${origin.width}px`,
        height: `${origin.height}px`,
      }
    : { top: "50dvh", left: "50vw", width: "18rem", height: "27rem" };

export const getMovieDialogMetrics = (
  isMobile: boolean,
  container?: HTMLElement | null,
) => {
  let viewportWidth = typeof window === "undefined" ? 1280 : window.innerWidth;
  let viewportHeight = typeof window === "undefined" ? 800 : window.innerHeight;

  if (container) {
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      viewportWidth = rect.width;
      viewportHeight = rect.height;
    }
  }

  return {
    targetWidth: Math.min(viewportWidth - 32, isMobile ? 544 : 1440),
    targetHeight: Math.min(viewportHeight - 32, isMobile ? 768 : 900),
  };
};

/* -------------------------------------------------------------------------- */
/*                   Sub-component: MetadataHeader                            */
/* -------------------------------------------------------------------------- */

interface MetadataHeaderProps {
  movie: Movie;
  metadataItems: string[];
  watchStatus: { title: string; detail: string; label: string };
  isWatchedByCurrentUser: boolean;
  isUpdatingWatchStatus: boolean;
  onToggleWatched?: () => void | Promise<void>;
  onToggleUserWatched?: (user: User | "Both") => void | Promise<void>;
  activeUsers?: User[];
  onEdit?: () => void;
}

export const MetadataHeader: React.FC<MetadataHeaderProps> = ({
  movie,
  metadataItems,
  isWatchedByCurrentUser: _isWatchedByCurrentUser,
  isUpdatingWatchStatus,
  onToggleWatched,
  onToggleUserWatched,
  activeUsers = [],
  onEdit,
}) => {
  const { requestLogin } = useProfileSelection();
  const isSeries = isTvSeries(movie);

  return (
    <header className="movie-details-modal__header">
      {/* Category & Type Eyebrow */}
      <div className="movie-details-modal__eyebrow">
        <span className="movie-details-modal__type-badge">
          {isSeries ? (
            <TvIcon size={12} style={{ marginRight: "0.3rem" }} />
          ) : (
            <FilmIcon size={12} style={{ marginRight: "0.3rem" }} />
          )}
          {isSeries ? "TV SERIES" : "FEATURE FILM"}
        </span>
        {movie.category && movie.category !== "TV Series" && (
          <span className="movie-details-modal__category-tag">
            {movie.category}
          </span>
        )}
      </div>

      <div className="movie-details-modal__title-row">
        <h2 id="movie-details-title" className="movie-details-modal__title" title={movie.title} data-title-length={movie.title.length > 40 ? "xlong" : movie.title.length > 22 ? "long" : undefined}>
          {movie.title}
        </h2>
      </div>

      {/* Specs Fact Pills */}
      {metadataItems.length > 0 && (
        <div
          className="movie-details-modal__fact-row"
          role="list"
          aria-label="Movie specs"
        >
          {metadataItems.map((item, index) => (
            <span
              key={`${item}-${index}`}
              className="movie-details-modal__fact-pill"
              role="listitem"
            >
              {item}
            </span>
          ))}
          {movie.imdbRating && movie.imdbRating !== "N/A" && (
            <span
              className="movie-details-modal__fact-pill movie-details-modal__fact-pill--imdb"
              role="listitem"
            >
              <StarIcon
                size={12}
                fill
                style={{ color: "#fbbf24", marginRight: "0.25rem" }}
              />
              {movie.imdbRating} IMDb
            </span>
          )}
        </div>
      )}

      {/* Person cards, then one row with the primary action and Edit. */}
      <div className="movie-details-modal__actions">
        <div
          className="movie-details-modal__avatar-toggles"
          role="group"
          aria-label="Mark watch status for Aaron and Electra"
          data-book-row="people"
        >
          {USERS.map((user) => {
            const isWatched = movie.watchedBy.includes(user);
            const isWatching = movie.watchingBy?.includes(user) ?? false;
            const status = isWatched
              ? "Watched"
              : isWatching
                ? "Watching"
                : "Not watched";
            const nextStatus = isWatched
              ? "not watched"
              : isWatching
                ? "watched"
                : "watching";
            const stateClass = isWatched
              ? "is-watched"
              : isWatching
                ? "is-watching"
                : "is-unwatched";

            const handleAvatarToggle = () => {
              if (onToggleUserWatched) {
                void onToggleUserWatched(user);
                return;
              }
              if (onToggleWatched && (activeUsers.includes(user) || activeUsers.length === 0)) {
                void onToggleWatched();
                return;
              }
              requestLogin(user);
            };

            return (
              <button
                key={user}
                type="button"
                className={`flipbook-avatar-btn flipbook-avatar-btn--${user.toLowerCase()} ${stateClass}`}
                onClick={handleAvatarToggle}
                disabled={isUpdatingWatchStatus}
                aria-pressed={isWatched || isWatching}
                aria-label={`${user}: ${status}. Tap to mark as ${nextStatus}.`}
                title={`${user}: ${status} (Tap to cycle to ${nextStatus})`}
              >
                <span className="flipbook-avatar-btn__face">
                  <WatchStatusArtwork user={user} status={isWatched ? "seen" : isWatching ? "watching" : "queue"} className="watch-expression-art" />
                  <span
                    className="flipbook-avatar-btn__badge"
                    aria-hidden="true"
                  >
                    {isWatched ? (
                      <CheckIcon size={10} />
                    ) : isWatching ? (
                      <PlayIcon size={10} />
                    ) : (
                      "+"
                    )}
                  </span>
                </span>
                <span className="flipbook-avatar-btn__info">
                  <span className="flipbook-avatar-btn__name">{user}</span>
                  <span className="flipbook-avatar-btn__status">{status}</span>
                </span>
              </button>
            );
          })}
          {(() => {
            const isBothWatched =
              movie.watchedBy.includes("Aaron") &&
              movie.watchedBy.includes("Electra");
            const handleBothToggle = () => {
              if (onToggleUserWatched) {
                void onToggleUserWatched("Both");
                return;
              }
              requestLogin();
            };

            return (
              <button
                type="button"
                className={`flipbook-avatar-btn flipbook-avatar-btn--both ${isBothWatched ? "is-watched" : "is-unwatched"}`}
                onClick={handleBothToggle}
                disabled={isUpdatingWatchStatus}
                aria-pressed={isBothWatched}
                aria-label={
                  isBothWatched
                    ? "Both watched. Tap to clear watch status for Aaron and Electra."
                    : "Watched by both: Tap to mark watched for both Aaron and Electra."
                }
                title={
                  isBothWatched
                    ? "Both watched (Tap to reset)"
                    : "Mark watched for both Aaron & Electra"
                }
              >
                <span className="flipbook-avatar-btn__face flipbook-avatar-btn__face--both">
                  <WatchStatusArtwork
                    status={isBothWatched ? "seen" : "watching"}
                    className="user-avatar-img watch-expression-art watch-expression-art--both"
                  />
                </span>
                <span className="flipbook-avatar-btn__info">
                  <span className="flipbook-avatar-btn__name">Both</span>
                  <span className="flipbook-avatar-btn__status">
                    {isBothWatched ? "Both watched" : "Mark both watched"}
                  </span>
                </span>
              </button>
            );
          })()}
        </div>

        <div
          className="movie-details-modal__primary-row"
          role="toolbar"
          aria-label="Movie actions"
          data-book-row="actions"
        >
          {movie.mediaType === "youtube" && movie.youtubeUrl ? (
            <YoutubeButton url={movie.youtubeUrl} movieTitle={movie.title} variant="full" />
          ) : (
            <StremioButton movie={movie} variant="full" />
          )}

          {onEdit && (
            <CardActionButton
              variant="outline"
              onClick={onEdit}
              leftIcon={<EditIcon />}
            >
              Edit
            </CardActionButton>
          )}
        </div>
      </div>
    </header>
  );
};

/* -------------------------------------------------------------------------- */
/*                     Sub-component: SummaryBand                             */
/* -------------------------------------------------------------------------- */

interface SummaryBandProps {
  movie: Movie;
  addedBy: string;
  watchStatusLabel: string;
}

export const SummaryBand: React.FC<SummaryBandProps> = ({
  movie,
  addedBy,
  watchStatusLabel,
}) => (
  <div
    className="movie-details-modal__summary-band"
    role="region"
    aria-label="Movie details summary"
  >
    <div className="movie-details-modal__summary-item">
      <span className="movie-details-modal__meta-label">Queued By</span>
      <span className="movie-details-modal__summary-value">{addedBy}</span>
      <span className="movie-details-modal__summary-sub">
        {formatMemoryTimestamp(movie.createdAt)}
      </span>
    </div>
    <div className="movie-details-modal__summary-item">
      <span className="movie-details-modal__meta-label">Watch Status</span>
      <span className="movie-details-modal__summary-value movie-details-modal__summary-value--accent">
        {watchStatusLabel}
      </span>
      <span className="movie-details-modal__summary-sub">
        {movie.watchedBy.length > 0 ? movie.watchedBy.join(" & ") : "In queue"}
      </span>
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/*                     Sub-component: BookOverview                            */
/* -------------------------------------------------------------------------- */

/**
 * The overview fills the page it sits on. If it still runs long it stops at the last whole
 * line with a More toggle, so the spread itself never needs to scroll.
 */
export const BookOverview: React.FC<{ text: string }> = ({ text }) => {
  const overviewId = React.useId();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const [lines, setLines] = useState<number | null>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const para = textRef.current;
    if (!box || !para) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(para).lineHeight) || 20;
      // Leave one line for the More toggle when the text does not fit.
      const fit = Math.max(2, Math.floor(box.clientHeight / lineHeight));
      const full = Math.round(para.scrollHeight / lineHeight);
      const long = full > fit;
      setOverflows(long);
      setLines(long ? Math.max(2, fit - 1) : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(para);
    return () => observer.disconnect();
  }, [text]);

  const clamped = overflows && !expanded && lines !== null;
  return (
    <div ref={boxRef} className={`book-overview__body${expanded ? " is-expanded" : ""}`}>
      <p
        ref={textRef}
        id={overviewId}
        className="movie-details-modal__plot book-overview__text"
        style={clamped ? ({ WebkitLineClamp: lines, lineClamp: lines } as React.CSSProperties) : undefined}
        data-clamped={clamped ? "true" : "false"}
      >
        {text}
      </p>
      {overflows ? (
        <button
          type="button"
          className="book-overview__more"
          aria-expanded={expanded}
          aria-controls={overviewId}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Less" : "More"}
        </button>
      ) : null}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                     Sub-component: PosterHero                              */
/* -------------------------------------------------------------------------- */

export interface PosterHeroProps {
  movie: Movie;
  watchStatusLabel: string;
  hasPosterError: boolean;
  onPosterError: () => void;
  isMobile?: boolean;
  metadataItems: string[];
  watchStatus: ReturnType<typeof getMovieWatchStatus>;
  isWatchedByCurrentUser: boolean;
  isUpdatingWatchStatus: boolean;
  onToggleWatched?: () => void | Promise<void>;
  onToggleUserWatched?: (user: User | "Both") => void | Promise<void>;
  activeUsers?: User[];
  onEdit?: () => void;
  onClose?: () => void;
  isOpen?: boolean;
}

export const PosterHero: React.FC<PosterHeroProps> = ({
  movie,
  watchStatusLabel: _watchStatusLabel,
  hasPosterError,
  onPosterError: _onPosterError,
  isMobile = false,
  metadataItems,
  watchStatus,
  isWatchedByCurrentUser,
  isUpdatingWatchStatus,
  onToggleWatched,
  onToggleUserWatched,
  activeUsers = [],
  onEdit,
  onClose: _onClose,
  isOpen = true,
}) => {
  const { isTv } = useViewport();
  const [turnedCount, setTurnedCount] = useState(0);
  const figureRef = useRef<HTMLElement | null>(null);
  const turnedRef = useRef(turnedCount);
  turnedRef.current = turnedCount;

  // Opening the details spread puts focus on Watch on Stremio (or YouTube), its main action.
  useEffect(() => {
    if (!isOpen || turnedCount !== 1) return;
    const timer = window.setTimeout(() => {
      const figure = figureRef.current;
      const active = document.activeElement;
      // Leave focus alone if the person already moved inside the spread.
      if (!figure || (active instanceof HTMLElement && figure.contains(active) && active.closest("[data-book-row]") && !active.closest('[data-book-row="nav"]'))) return;
      figure.querySelector<HTMLElement>('[data-book-row="actions"] > :is(a[href], button)')?.focus({ preventScroll: true });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isOpen, turnedCount]);

  /* Left/Right move along the focused row (people, actions, page tabs). Past the end of a row,
     or from anything that is not in a row, they turn the page. Up/Down step between those rows
     in order. Everything else, including Escape/Backspace to close, stays with spatial
     navigation; this listener runs before it. */
  const turnTo = useCallback((target: number) => {
    setTurnedCount(target);
    if (target === 0) {
      window.requestAnimationFrame(() =>
        figureRef.current?.querySelector<HTMLElement>('[data-book-tab="details"]')?.focus({ preventScroll: true }),
      );
    }
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    const rowItems = (row: Element) => [...row.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)")];
    const onKey = (event: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      const figure = figureRef.current;
      const active = document.activeElement;
      if (!figure || !(active instanceof HTMLElement) || !figure.contains(active)) return;
      if (active.matches("input,textarea,select") || active.isContentEditable) return;
      const row = active.closest<HTMLElement>("[data-book-row]");
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        // Rows stack people, actions, then page tabs. Only the tabs show while on the cover.
        if (!row) return;
        const names = turnedRef.current === 1 ? ["people", "actions", "nav"] : ["nav"];
        const position = names.indexOf(row.dataset.bookRow ?? "");
        const nextName = names[position + (event.key === "ArrowDown" ? 1 : -1)];
        const nextRow = position >= 0 && nextName ? figure.querySelector(`[data-book-row="${nextName}"]`) : null;
        const items = nextRow ? rowItems(nextRow) : [];
        if (!items.length) return;
        const from = active.getBoundingClientRect();
        const centre = from.left + from.width / 2;
        const target = items.reduce((best, item) => {
          const box = item.getBoundingClientRect();
          const bestBox = best.getBoundingClientRect();
          return Math.abs(box.left + box.width / 2 - centre) < Math.abs(bestBox.left + bestBox.width / 2 - centre) ? item : best;
        });
        event.preventDefault();
        event.stopPropagation();
        playXmbCue("cursor", event.repeat);
        target.focus({ preventScroll: true });
        return;
      }
      const forward = event.key === "ArrowRight";
      if (row) {
        const items = rowItems(row);
        const index = items.findIndex((item) => item === active || item.contains(active));
        const next = items[index + (forward ? 1 : -1)];
        if (index >= 0 && next) {
          event.preventDefault();
          event.stopPropagation();
          playXmbCue("cursor", event.repeat);
          next.focus({ preventScroll: true });
          return;
        }
      }
      const target = Math.max(0, Math.min(1, turnedRef.current + (forward ? 1 : -1)));
      // Nothing to turn to: let spatial navigation move on (for example to the overview's More).
      if (target === turnedRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      playXmbCue("cursor", event.repeat);
      turnTo(target);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isOpen, turnTo]);

  const rawPosterUrl = movie.customPosterUrl || movie.posterUrl;
  const cachedPoster =
    getCachedObjectUrlSync(rawPosterUrl) || getCachedPosterUrlSync(rawPosterUrl);
  const resolvedPosterUrl = cachedPoster || rawPosterUrl;
  const isCustomOrValid = Boolean(resolvedPosterUrl) && !hasPosterError;
  const activePosterUrl = isCustomOrValid
    ? (resolvedPosterUrl as string)
    : resolvePosterUrl(undefined, movie.id || movie.title);

  // Define the booklet pages
  const pages: PageFlipLeaf[] = useMemo(() => {
    return [
      {
        id: "cover",
        front: activePosterUrl,
        frontAlt: `${movie.title} cover`,
        back: (
          <div className="book-page book-page--meta border-l border-white/10 select-none relative z-10">
            <MetadataHeader
              movie={movie}
              metadataItems={metadataItems}
              watchStatus={watchStatus}
              isWatchedByCurrentUser={isWatchedByCurrentUser}
              isUpdatingWatchStatus={isUpdatingWatchStatus}
              onToggleWatched={onToggleWatched}
              onToggleUserWatched={onToggleUserWatched}
              activeUsers={activeUsers}
              onEdit={onEdit}
            />
          </div>
        ),
      },
      {
        id: "details",
        front: (
          <div className="book-page book-page--details border-r border-white/10 select-none">
            {movie.plot ? (
              <section
                aria-labelledby="movie-overview-heading"
                className="book-overview"
              >
                <h3
                  id="movie-overview-heading"
                  className="movie-details-modal__section-label"
                >
                  Overview
                </h3>
                <BookOverview text={movie.plot} />
              </section>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
                No overview recorded for this title.
              </div>
            )}
            <footer className="book-page__meta">
              <span>
                Added {new Date(movie.createdAt).toLocaleDateString()}
              </span>
              <span>
                {movie.watchedBy.length === 2
                  ? "Watched by Aaron & Electra"
                  : movie.watchedBy.length === 1
                    ? `Watched by ${movie.watchedBy[0]}`
                    : "Not watched yet"}
              </span>
            </footer>
          </div>
        ),
      },
    ];
  }, [
    movie,
    activePosterUrl,
    metadataItems,
    watchStatus,
    isWatchedByCurrentUser,
    isUpdatingWatchStatus,
    onToggleWatched,
    onToggleUserWatched,
    activeUsers,
    onEdit,
  ]);

  // Short screens (a 1080p TV runs a 960x540 viewport) get a slightly smaller leaf so the
  // spread and its page tabs fit without clipping under the frame.
  const isShort = useMediaQuery("(max-height: 600px)");
  const bookWidth = isMobile ? 180 : isShort ? 260 : 280;
  const bookHeight = isMobile ? 270 : isShort ? 390 : 420;
  const bookSpineShift = isMobile ? 85 : isShort ? 120 : 130;

  const navTabs = [
    { label: "Cover", index: 0 },
    { label: "Details", index: 1 },
  ];

  return (
    <figure
      ref={figureRef}
      className="movie-details-modal__poster-shell !flex-1 !bg-transparent"
      aria-label={`Poster for ${movie.title}`}
    >
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-3 pt-6 sm:p-4 sm:pt-8">
        <div
          data-movie-details-interactive="true"
          style={{ display: "flex", justifyContent: "center", alignItems: "center" }}
        >
          <PageFlip
            pages={pages}
            pageWidth={bookWidth}
            pageHeight={bookHeight}
            spineShift={bookSpineShift}
            pageRadius={isMobile ? 6 : 8}
            turnAngle={180}
            peekAngle={14}
            shadow={0.45}
            closeOnLeave={false}
            forceClose={!isOpen}
            autoOpen={isOpen}
            maxTurnCount={1}
            turnedCount={turnedCount}
            onPageChange={(count) => setTurnedCount(count)}
          />
        </div>

        {/* Booklet Controls & Tab Selector */}
        <nav
          className="booklet-nav flex flex-col items-center gap-2 mt-4 sm:mt-5 select-none"
          aria-label="Booklet navigation"
          data-movie-details-interactive="true"
        >
          <div
            className="flex items-center gap-0.5 p-1 rounded-full bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-2xl"
            role="group"
            aria-label="Book pages"
            data-book-row="nav"
          >
            {navTabs.map((tab) => {
              const isActive = turnedCount === tab.index;
              return (
                <button
                  key={tab.index}
                  type="button"
                  onClick={() => setTurnedCount(tab.index)}
                  aria-current={isActive ? "page" : undefined}
                  data-book-tab={tab.label.toLowerCase()}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer ${
                    isActive
                      ? "bg-white text-slate-950 font-semibold shadow-sm scale-100"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="booklet-nav__hint text-[11px] text-white/50 tracking-wide font-normal">
            {isTv ? "◀ ▶ turn pages · Back to close" : isMobile ? "Swipe to turn pages" : "← → turn pages · Esc to close"}
          </span>
        </nav>
      </div>
    </figure>
  );
};

export type WatchArtworkStatus = "queue" | "watching" | "seen";

/** Frame the supplied transparent artwork without modifying its source pixels. */
export function WatchStatusArtwork({
  status,
  className,
  user,
}: {
  status: WatchArtworkStatus;
  className?: string;
  user?: "Aaron" | "Electra";
}) {
  const artwork = {
    queue: {
      width: 1693,
      height: 929,
      viewBox: "200 30 1300 860",
      aaronViewBox: "200 30 670 860",
      electraViewBox: "830 30 670 860",
    },
    watching: {
      width: 1774,
      height: 887,
      viewBox: "230 60 1300 780",
      aaronViewBox: "230 60 670 780",
      electraViewBox: "860 60 670 780",
    },
    seen: {
      width: 1538,
      height: 1022,
      viewBox: "60 10 1410 960",
      aaronViewBox: "60 10 715 960",
      electraViewBox: "755 10 715 960",
    },
  }[status];

  const resolvedViewBox =
    user === "Aaron"
      ? artwork.aaronViewBox
      : user === "Electra"
        ? artwork.electraViewBox
        : artwork.viewBox;

  return (
    <svg
      className={className}
      viewBox={resolvedViewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <image
        href={`/avatars/${status}-artwork-transparent.png`}
        width={artwork.width}
        height={artwork.height}
      />
    </svg>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  content: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  /** Zero-count options recede but stay reachable. */
  empty?: boolean;
  autofocus?: boolean;
  /** Colour key for the option; the highlight takes the chosen option's tone. */
  tone?: string;
}

/**
 * Segmented pills with one highlight that glides to the chosen option. `radio` always has one
 * choice; `toggle` lets the chosen option be pressed again to clear it.
 */
export function SlidingSegments<T extends string>({
  label,
  options,
  value,
  onSelect,
  mode = "radio",
  className = "",
}: {
  label: string;
  options: Array<SegmentOption<T>>;
  value: T | null;
  onSelect: (value: T) => void;
  mode?: "radio" | "toggle";
  className?: string;
}) {
  const groupRef = React.useRef<HTMLDivElement | null>(null);
  const [pill, setPill] = React.useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Callers build `options` inline, so key the effect on the option values, not the array.
  const optionKey = options.map((option) => option.value).join("|");
  // The pill copies the chosen option's box exactly, so it can never cover a neighbour. It is
  // re-measured whenever the group or any option changes size (fonts, counts, TV scale).
  React.useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const measure = () => {
      const active = group.querySelector<HTMLElement>('[data-segment-active="true"]');
      setPill((current) => {
        if (!active) return null;
        const next = { x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight };
        return current && current.x === next.x && current.y === next.y && current.w === next.w && current.h === next.h
          ? current
          : next;
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    group.querySelectorAll(".settings-menu__opt").forEach((option) => observer.observe(option));
    return () => observer.disconnect();
  }, [value, optionKey]);

  return (
    <div
      ref={groupRef}
      className={`settings-menu__seg${className ? ` ${className}` : ""}`}
      role={mode === "radio" ? "radiogroup" : "group"}
      aria-label={label}
      style={pill
        ? ({ "--pill-x": `${pill.x}px`, "--pill-y": `${pill.y}px`, "--pill-w": `${pill.w}px`, "--pill-h": `${pill.h}px` } as React.CSSProperties)
        : undefined}
      data-has-pill={pill ? "true" : "false"}
      data-active-tone={options.find((option) => option.value === value)?.tone}
    >
      <span className="settings-menu__pill" aria-hidden="true" />
      {options.map((option) => {
        const selected = option.value === value;
        const state = mode === "radio"
          ? { role: "radio", "aria-checked": selected }
          : { "aria-pressed": selected };
        return (
          <button
            key={option.value}
            type="button"
            className={`settings-menu__opt${selected ? " is-active" : ""}${option.empty ? " is-empty" : ""}`}
            data-segment-active={selected ? "true" : undefined}
            aria-label={option.ariaLabel}
            title={option.title}
            {...state}
            {...(option.autofocus ? { "data-tv-autofocus": "" } : {})}
            {...(option.tone ? { "data-tone": option.tone } : {})}
            onClick={() => onSelect(option.value)}
          >
            {option.content}
          </button>
        );
      })}
    </div>
  );
}

/** A pixel-style on/off switch whose knob slides across a little track. */
export function SettingsSwitch({
  label,
  checked,
  onChange,
  silent = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Skip the select cue when the change already plays its own sound. */
  silent?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`settings-switch${checked ? " is-on" : ""}`}
      onClick={() => {
        if (!silent) playXmbSelect();
        onChange(!checked);
      }}
    >
      <span className="settings-switch__track" aria-hidden="true">
        <span className="settings-switch__knob" />
      </span>
      <span className="settings-switch__label">{label}</span>
    </button>
  );
}
