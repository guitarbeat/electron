import {
  CollectionEmptyState,
  MoviesEmptyIllustration,
  OrbitLoader,
} from "@/components/ui";
import { MovieInlineBooklet } from "./MovieInlineBooklet";
import { MovieEditModal } from "./MovieEditModal";
import { SuggestionCard } from "./SuggestionCard";
import { MovieCard } from "./MovieCard";
import { SettingsSwitch } from "./shared";
import { MovieWallFilters } from "./MovieWallFilters";
import LibrarySearch from "@/components/library/LibrarySearch";
import {
  catalogLoadFailed,
  DEFAULT_MOVIE_WALL_FILTERS,
  filterMovieWall,
  hasActiveMovieWallFilters,
  movieWallPlaceholder,
  type MovieWallFilterState,
} from "./movieWallUtils";
import DriftWall from "@/components/ui/DriftWall";
import { interleaveCollectionItems } from "@/components/ui/uiUtils";

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import type {
  Movie,
  User,
  MovieSuggestion,
} from "@/shared/types";

import { useViewport } from "@/app/providerContexts";
import { mediaBreakpoints } from "@/hooks/ui/useMediaQuery";
import { useTVFocusManagement } from "@/hooks/useTVFocusManagement";
import {
  currentXmbSoundsEnabled,
  playXmbCue,
  setXmbSoundsEnabled,
  subscribeXmbSounds,
} from "@/services/xmbAudio";
import { spacing } from "@/theme/tokens";
import {
  getWorkspaceCollectionState,
  readStoredBoolean,
  readStoredString,
  writeStoredBoolean,
  writeStoredString,
} from "@/utils";

import {
  MovieSections,
  MovieBodyActions,
  MovieTransitionOrigin,
} from "./shared";

interface Props_MovieSectionBody {
  sections: MovieSections;
  isLoading: boolean;
  isSuggestionsLoading: boolean;
  currentUser: User | null;
  activeUsers?: User[];
  isMobile: boolean;
  processingSuggestionId: string | null;
  successMovieId: string | null;
  onAcceptSuggestion: (s: MovieSuggestion) => void;
  onRejectSuggestion: (s: MovieSuggestion) => void;
  onDeleteRequest: (movie: Movie) => void;
  onToggleError: (msg: string) => void;
  loadError?: Error | null;
  loadDegraded?: boolean;
  onRetryLoad?: () => void;
  actions: MovieBodyActions;
  posterPlaceCards?: React.ReactNode[];
}

const CARD_ENTRANCE_INITIAL = { opacity: 0, y: 12, scale: 0.955 } as const;
const CARD_ENTRANCE_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;
const CARD_ENTRANCE_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 28,
  mass: 0.68,
};

const DRAG_SCROLL_BLOCKED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [data-notch-panel], .movie-inline-booklet, .movie-booklets-floating-bar, .settings-menu, .y2k-library-search.is-expanded, .y2k-add-form.is-expanded';
const DRAG_THRESHOLD_PX = 6;
const MOMENTUM_MIN_VELOCITY = 0.12;
const MOMENTUM_STOP_VELOCITY = 0.03;
const GENTLE_SNAP_DURATION_MS = 220;
const TOUCH_SNAP_SETTLE_MS = 140;

function computeMobileGridColumns(cardCount: number): number {
  if (cardCount <= 2) return 2;
  if (cardCount <= 4) return 3;
  return Math.min(6, Math.max(4, Math.ceil(Math.sqrt(cardCount * 1.15))));
}

export const MovieSectionBody: React.FC<Props_MovieSectionBody> = ({
  sections,
  isLoading,
  isSuggestionsLoading,
  currentUser,
  activeUsers = [],
  isMobile,
  processingSuggestionId,
  successMovieId,
  onAcceptSuggestion,
  onRejectSuggestion,
  onDeleteRequest,
  onToggleError,
  loadError = null,
  loadDegraded = false,
  onRetryLoad,
  actions,
}) => {
  const { isTv } = useViewport();
  const shouldReduceMotion = useReducedMotion();
  const soundsOn = React.useSyncExternalStore(
    subscribeXmbSounds,
    () => currentXmbSoundsEnabled(isTv),
    () => false,
  );
  const [view, setView] = React.useState<"grid" | "wall">(() =>
    readStoredString("movies-view") === "wall" ? "wall" : "grid",
  );
  const [bookletClosedIds, setBookletClosedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const changeView = (next: "grid" | "wall") => {
    setView(next);
    if (next === "grid") {
      setBookletClosedIds(new Set());
    }
    writeStoredString("movies-view", next);
  };
  const [showBadges, setShowBadgesState] = React.useState<boolean>(() =>
    readStoredBoolean("movies-show-badges", true),
  );
  const setShowBadges = (next: boolean) => {
    setShowBadgesState(next);
    writeStoredBoolean("movies-show-badges", next);
  };
  const [dimWatched, setDimWatchedState] = React.useState<boolean>(() =>
    readStoredBoolean("movies-dim-watched", true),
  );
  const setDimWatched = (next: boolean) => {
    setDimWatchedState(next);
    writeStoredBoolean("movies-dim-watched", next);
  };
  const wallContainerRef = React.useRef<HTMLDivElement | null>(null);
  const gridContainerRef = React.useRef<HTMLDivElement | null>(null);
  const gridCanvasRef = React.useRef<HTMLDivElement | null>(null);
  const gridSnapshotRef = React.useRef<Map<string, { left: number; top: number }> | null>(
    null,
  );
  const [openMovieIds, setOpenMovieIds] = React.useState<string[]>([]);
  const [closingMovieIds, setClosingMovieIds] = React.useState<string[]>([]);
  const [movieOrigins, setMovieOrigins] = React.useState<
    Record<string, MovieTransitionOrigin>
  >({});
  const [updatingMovieIds, setUpdatingMovieIds] = React.useState<Record<string, boolean>>({});
  const [editMovie, setEditMovie] = React.useState<Movie | null>(null);
  const [wallFilters, setWallFilters] = React.useState<MovieWallFilterState>(
    DEFAULT_MOVIE_WALL_FILTERS,
  );

  // Keyboard/remote users must not be dropped onto <body> when a booklet opens or folds shut:
  // move focus into the opened booklet, and back to its poster once it closes.
  const pendingBookletFocusRef = React.useRef<{ movieId: string; target: "booklet" | "card" } | null>(null);

  const openMovieSet = React.useMemo(() => new Set(openMovieIds), [openMovieIds]);
  const closingMovieSet = React.useMemo(() => new Set(closingMovieIds), [closingMovieIds]);

  const snapshotGridPositions = React.useCallback(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas) return;
    const map = new Map<string, { left: number; top: number }>();
    const items = canvas.querySelectorAll<HTMLElement>("[data-grid-item-key]");
    items.forEach((el) => {
      const key = el.getAttribute("data-grid-item-key");
      if (!key) return;
      const rect = el.getBoundingClientRect();
      map.set(key, { left: rect.left, top: rect.top });
    });
    gridSnapshotRef.current = map;
  }, []);

  React.useLayoutEffect(() => {
    const prevMap = gridSnapshotRef.current;
    const canvas = gridCanvasRef.current;
    if (!prevMap || !canvas) return;
    gridSnapshotRef.current = null;

    const items = canvas.querySelectorAll<HTMLElement>("[data-grid-item-key]");
    items.forEach((el) => {
      const key = el.getAttribute("data-grid-item-key");
      if (!key) return;
      const prev = prevMap.get(key);
      if (!prev) return;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      if (typeof el.animate !== "function") return;
      el.getAnimations?.().forEach((anim) => anim.cancel());
      el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: "translate3d(0, 0, 0)" },
        ],
        {
          duration: 420,
          easing: "cubic-bezier(0.34, 1.38, 0.64, 1)",
        },
      );
    });
  }, [openMovieIds, closingMovieIds]);

  const openMovieDetails = React.useCallback(
    (movie: Movie, origin?: MovieTransitionOrigin | null) => {
      snapshotGridPositions();
      if (origin && origin.width > 0 && origin.height > 0) {
        setMovieOrigins((prev) => ({ ...prev, [movie.id]: origin }));
      }
      setClosingMovieIds((prev) => prev.filter((id) => id !== movie.id));
      pendingBookletFocusRef.current = { movieId: movie.id, target: "booklet" };
      setOpenMovieIds((prev) =>
        prev.includes(movie.id) ? prev : [...prev, movie.id],
      );
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("workspace:movie-selected", {
            detail: { movieId: movie.id, title: movie.title },
          }),
        );
      }
    },
    [snapshotGridPositions],
  );

  const startClosingMovieBooklet = React.useCallback(
    (movieId: string) => {
      snapshotGridPositions();
      setClosingMovieIds((prev) =>
        prev.includes(movieId) ? prev : [...prev, movieId],
      );
    },
    [snapshotGridPositions],
  );

  const closeMovieBooklet = React.useCallback((movieId: string) => {
    if (typeof document !== "undefined") {
      const active = document.activeElement;
      const item = gridCanvasRef.current?.querySelector(`[data-movie-id="${CSS.escape(movieId)}"]`);
      if (!active || active === document.body || (item && item.contains(active))) {
        pendingBookletFocusRef.current = { movieId, target: "card" };
      }
    }
    setClosingMovieIds((prev) => prev.filter((id) => id !== movieId));
    setOpenMovieIds((prev) => prev.filter((id) => id !== movieId));
    setBookletClosedIds((prev) => {
      if (prev.has(movieId)) return prev;
      const next = new Set(prev);
      next.add(movieId);
      return next;
    });
  }, []);

  React.useEffect(() => {
    const pending = pendingBookletFocusRef.current;
    if (!pending || typeof window === "undefined") return undefined;
    let frame = 0;
    const startedAt = performance.now();
    const tryFocus = () => {
      const elapsed = performance.now() - startedAt;
      const canvas = gridCanvasRef.current;
      const item = canvas?.querySelector<HTMLElement>(`[data-movie-id="${CSS.escape(pending.movieId)}"]`);
      const target =
        pending.target === "booklet"
          ? (item?.querySelector<HTMLElement>('[data-book-row="actions"] :is(a[href], button)') ??
            (elapsed > 1500 ? item?.querySelector<HTMLElement>("[data-book-row] button") : null))
          : item?.querySelector<HTMLElement>(".movie-item-details-hit-area");
      if (target) {
        target.focus({ preventScroll: true });
        // Leaves are inert while the cover turns; keep trying until focus actually lands.
        if (document.activeElement === target) {
          pendingBookletFocusRef.current = null;
          return;
        }
      }
      // The spread mounts once the cover has turned; give up quietly if it never does.
      if (elapsed < 2500) frame = window.requestAnimationFrame(tryFocus);
    };
    frame = window.requestAnimationFrame(tryFocus);
    return () => window.cancelAnimationFrame(frame);
  }, [openMovieIds, closingMovieIds]);

  const toggleMovieBooklet = React.useCallback(
    (movie: Movie) => {
      if (openMovieIds.includes(movie.id)) {
        startClosingMovieBooklet(movie.id);
      } else {
        openMovieDetails(movie);
      }
    },
    [openMovieIds, startClosingMovieBooklet, openMovieDetails],
  );

  const closeAllMovieBooklets = React.useCallback(() => {
    if (openMovieIds.length === 0) return;
    snapshotGridPositions();
    setClosingMovieIds([...openMovieIds]);
  }, [openMovieIds, snapshotGridPositions]);

  const [viewportSize, setViewportSize] = React.useState<{
    width: number;
    height: number;
  }>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1440,
    height: typeof window !== "undefined" ? window.innerHeight : 900,
  }));

  React.useEffect(() => {
    const handleResize = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, []);

  const viewportWidth = viewportSize.width;
  const viewportHeight = viewportSize.height;

  const { tileWidth, tileHeight, gap, dynamicColumns } = React.useMemo(() => {
    if (isMobile || viewportWidth < 640) {
      const shortEdge = Math.min(viewportWidth, viewportHeight);
      const width = Math.max(144, Math.min(172, Math.round(shortEdge * 0.41)));
      const cols = viewportWidth > viewportHeight ? Math.max(4, Math.min(6, Math.floor(viewportWidth / (width + 12)))) : 4;
      return {
        tileWidth: width,
        tileHeight: Math.round(width * 1.5),
        gap: 12,
        dynamicColumns: cols,
      };
    }
    if (viewportWidth < 1024) {
      const slotW = 112; // 98px card + 14px gap (6-8 cols on tablet/small screen)
      const targetCols = Math.max(6, Math.floor(viewportWidth / slotW));
      return {
        tileWidth: 98,
        tileHeight: 147,
        gap: 14,
        dynamicColumns: targetCols % 2 === 0 ? targetCols : targetCols + 1,
      };
    }
    if (viewportWidth < 1600) {
      const slotW = 126; // 112px card + 14px gap (8-10 cols on desktop)
      const targetCols = Math.max(8, Math.floor(viewportWidth / slotW));
      return {
        tileWidth: 112,
        tileHeight: 168,
        gap: 14,
        dynamicColumns: targetCols % 2 === 0 ? targetCols : targetCols + 1,
      };
    }
    const slotW = 136; // 120px card + 16px gap (10-14+ cols on large displays)
    const targetCols = Math.max(10, Math.floor(viewportWidth / slotW));
    return {
      tileWidth: 120,
      tileHeight: 180,
      gap: 16,
      dynamicColumns: targetCols % 2 === 0 ? targetCols : targetCols + 1,
    };
  }, [isMobile, viewportWidth, viewportHeight]);

  const collectionState = getWorkspaceCollectionState({
    itemCount: sections.queue.length + sections.completed.length,
    suggestionCount: sections.suggestions.length,
    isLoadingItems: isLoading,
    isLoadingSuggestions: isSuggestionsLoading,
  });

  const allMovies = React.useMemo(() => {
    const seenMovieIds = new Set<string>();
    return [...sections.queue, ...sections.completed].filter((movie) => {
      if (!movie?.id || seenMovieIds.has(movie.id)) return false;
      seenMovieIds.add(movie.id);
      return true;
    });
  }, [sections.queue, sections.completed]);

  const filteredMovies = React.useMemo(
    () => filterMovieWall(allMovies, wallFilters),
    [allMovies, wallFilters],
  );
  const hasActiveFilters = hasActiveMovieWallFilters(wallFilters);

  React.useEffect(() => {
    if (!hasActiveFilters || openMovieIds.length === 0) return;
    const visibleIds = new Set(filteredMovies.map((movie) => movie.id));
    setOpenMovieIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [hasActiveFilters, filteredMovies, openMovieIds.length]);

  // Pressing Escape closes all open in-place booklets when no dialog or notch is active
  React.useEffect(() => {
    if (openMovieIds.length === 0) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const hasOpenOverlay = document.querySelector(
        '[role="dialog"], [role="alertdialog"], [data-notch-panel]:not(.dyn-notch-ghost), details[open]',
      );
      if (hasOpenOverlay) return;
      event.preventDefault();
      event.stopPropagation();
      playXmbCue("cancel");
      closeAllMovieBooklets();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openMovieIds.length, closeAllMovieBooklets]);

  React.useEffect(() => {
    if (collectionState !== "loading" && typeof window !== "undefined") {
      (window as unknown as { __electronCollectionReady?: boolean }).__electronCollectionReady = true;
      window.dispatchEvent(new CustomEvent("workspace-collection-ready"));
    }
  }, [collectionState]);

  const hasLoggedInUser = Boolean(currentUser || activeUsers.length > 0);

  const handleToggleMovieWatch = React.useCallback(
    async (movieId: string, targetUser?: User | "Both") => {
      setUpdatingMovieIds((prev) => ({ ...prev, [movieId]: true }));
      try {
        await actions.toggleWatched(movieId, targetUser);
      } finally {
        setUpdatingMovieIds((prev) => ({ ...prev, [movieId]: false }));
      }
    },
    [actions],
  );

  const renderInlineBooklet = React.useCallback(
    (movie: Movie) => (
      <MovieInlineBooklet
        key={`booklet-${movie.id}`}
        movie={movie}
        currentUser={currentUser}
        activeUsers={activeUsers}
        isWatchedByCurrentUser={Boolean(
          currentUser && movie.watchedBy.includes(currentUser),
        )}
        isUpdatingWatchStatus={Boolean(updatingMovieIds[movie.id])}
        onToggleWatched={
          hasLoggedInUser
            ? () => handleToggleMovieWatch(movie.id)
            : undefined
        }
        onToggleUserWatched={
          hasLoggedInUser
            ? (user) => handleToggleMovieWatch(movie.id, user)
            : undefined
        }
        onEdit={
          hasLoggedInUser
            ? () => {
                setEditMovie(movie);
              }
            : undefined
        }
        onStartClose={() => startClosingMovieBooklet(movie.id)}
        onClose={() => closeMovieBooklet(movie.id)}
        isClosingExternal={closingMovieSet.has(movie.id)}
        isMobile={isMobile}
        initialPosterSize={movieOrigins[movie.id] ?? null}
      />
    ),
    [
      currentUser,
      activeUsers,
      updatingMovieIds,
      hasLoggedInUser,
      handleToggleMovieWatch,
      startClosingMovieBooklet,
      closeMovieBooklet,
      closingMovieSet,
      isMobile,
      movieOrigins,
    ],
  );

  const unifiedCards = React.useMemo(() => {
    const renderMovie = (movie: Movie, index: number) => {
      const hasPoster = Boolean(movie.posterUrl || movie.customPosterUrl);
      const element = (
        <MovieCard
          key={movie.id}
          movie={movie}
          currentUser={currentUser}
          activeUsers={activeUsers}
          onToggle={(user) => {
            actions.toggleWatched(movie.id, user);
          }}
          onToggleError={onToggleError}
          onEditMetadata={async (updates) => {
            await actions.editMovie(movie.id, updates);
          }}
          onDelete={() => onDeleteRequest(movie)}
          isHighlighted={successMovieId === movie.id}
          onOpenDetails={openMovieDetails}
          priorityPoster={index < (isMobile ? 6 : 8)}
          showBadges={showBadges}
          dimWatched={dimWatched}
        />
      );
      return React.cloneElement(element, { "data-height-ratio": hasPoster ? 1 : 0.55 } as React.HTMLAttributes<HTMLElement>);
    };

    if (collectionState === "loading") return [];

    // Deduplicate suggestions
    const seenSuggestionIds = new Set<string>();
    const uniqueSuggestions: MovieSuggestion[] = [];
    for (const suggestion of sections.suggestions) {
      if (suggestion && suggestion.id && !seenSuggestionIds.has(suggestion.id)) {
        seenSuggestionIds.add(suggestion.id);
        uniqueSuggestions.push(suggestion);
      }
    }

    const suggestionCards = hasLoggedInUser
      ? uniqueSuggestions.map((suggestion) => (
          <SuggestionCard
            key={`suggestion-${suggestion.id}`}
            suggestion={suggestion}
            onAccept={() => void onAcceptSuggestion(suggestion)}
            onReject={() => void onRejectSuggestion(suggestion)}
            canRespond={hasLoggedInUser}
            disableActions={!hasLoggedInUser}
            isProcessing={processingSuggestionId === suggestion.id}
          />
        ))
      : [];
    const movieCards = filteredMovies.map(renderMovie);

    if (hasActiveFilters) return movieCards;

    return interleaveCollectionItems(
      suggestionCards,
      movieCards,
    );
  }, [
    collectionState,
    isMobile,
    filteredMovies,
    hasActiveFilters,
    sections.suggestions,
    currentUser,
    activeUsers,
    hasLoggedInUser,
    processingSuggestionId,
    successMovieId,
    onAcceptSuggestion,
    onRejectSuggestion,
    actions,
    onDeleteRequest,
    onToggleError,
    openMovieDetails,
    showBadges,
    dimWatched,
  ]);
  const wallPlaceholder = movieWallPlaceholder({
    hasActiveFilters,
    loadFailed: catalogLoadFailed({
      error: loadError,
      degraded: loadDegraded,
      movieCount: allMovies.length,
    }),
  });

  const handleTileClick = (item: unknown) => {
    if (!React.isValidElement(item) || !item.props) {
      return;
    }

    const props = item.props as {
      movie?: Movie;
      "data-chat-card"?: boolean;
      isChatCard?: boolean;
    };

    if (props["data-chat-card"] || props.isChatCard) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("open-chat-experience"));
      }
      return;
    }

    const movie = props.movie;
    if (!movie) {
      return;
    }

    toggleMovieBooklet(movie);
  };

  const openWallMovies = React.useMemo(() => {
    if (openMovieIds.length === 0) return [];
    const movieById = new Map(allMovies.map((m) => [m.id, m]));
    return openMovieIds
      .map((id) => movieById.get(id))
      .filter((m): m is Movie => Boolean(m));
  }, [openMovieIds, allMovies]);

  const gridItemKeys = React.useMemo(
    () =>
      unifiedCards.map((card, index) =>
        String(React.isValidElement(card) ? card.key ?? index : index),
      ),
    [unifiedCards],
  );

  const { registerElement: registerGridElement } = useTVFocusManagement({
    containerRef: gridContainerRef,
    itemKeys: gridItemKeys,
    enabled: isTv && view === "grid" && unifiedCards.length > 0,
    suspended: Boolean(editMovie),
    trapFocus: true,
  });

  // Auto-hide mobile corner notches when scrolling down the poster grid; reveal on scroll up or edges.
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    const root = document.documentElement;
    const clearHidden = () => root.removeAttribute("data-mobile-chrome-hidden");

    const grid = gridContainerRef.current;
    if (
      !grid ||
      view !== "grid" ||
      collectionState === "loading" ||
      unifiedCards.length === 0 ||
      shouldReduceMotion ||
      openMovieIds.length > 0 ||
      Boolean(editMovie)
    ) {
      clearHidden();
      return;
    }

    const mobileMq = window.matchMedia?.(mediaBreakpoints.mobileChrome);
    if (mobileMq && !mobileMq.matches) {
      clearHidden();
      return;
    }

    let lastScrollTop = grid.scrollTop;
    let directionAccum = 0;

    const handleScroll = () => {
      if (mobileMq && !mobileMq.matches) {
        clearHidden();
        return;
      }

      const currentTop = Math.max(0, grid.scrollTop);
      const maxScroll = Math.max(0, grid.scrollHeight - grid.clientHeight);
      const delta = currentTop - lastScrollTop;
      lastScrollTop = currentTop;

      if (currentTop <= 24 || (maxScroll > 0 && currentTop >= maxScroll - 24)) {
        directionAccum = 0;
        clearHidden();
        return;
      }

      if (delta === 0) return;

      if ((delta > 0 && directionAccum < 0) || (delta < 0 && directionAccum > 0)) {
        directionAccum = delta;
      } else {
        directionAccum += delta;
      }

      if (directionAccum >= 32 && currentTop > 48) {
        root.setAttribute("data-mobile-chrome-hidden", "true");
        directionAccum = 0;
      } else if (directionAccum <= -12) {
        clearHidden();
        directionAccum = 0;
      }
    };

    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (!event.matches) clearHidden();
    };

    grid.addEventListener("scroll", handleScroll, { passive: true });
    mobileMq?.addEventListener?.("change", handleMediaChange);

    return () => {
      grid.removeEventListener("scroll", handleScroll);
      mobileMq?.removeEventListener?.("change", handleMediaChange);
      clearHidden();
    };
  }, [
    view,
    collectionState,
    unifiedCards.length,
    shouldReduceMotion,
    openMovieIds.length,
    editMovie,
  ]);

  // 2D grab-and-drag scrolling with momentum glide and gentle, interruptible column snap
  // (works for mouse/pen pointer drag and pairs with native 2D touch panning on phones).
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const grid = gridContainerRef.current;
    if (!grid || view !== "grid" || collectionState === "loading" || unifiedCards.length === 0) {
      return;
    }

    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastTime = 0;
    let startScrollLeft = 0;
    let startScrollTop = 0;
    let vx = 0;
    let vy = 0;
    let isDragging = false;
    let isTouching = false;
    let isSnapping = false;
    let lastSeenScrollLeft = grid.scrollLeft;
    let suppressNextClick = false;
    let suppressTimer: number | null = null;
    let momentumRafId: number | null = null;
    let snapRafId: number | null = null;
    let snapSettleTimer: number | null = null;

    const clearSnapSettleTimer = () => {
      if (snapSettleTimer !== null) {
        window.clearTimeout(snapSettleTimer);
        snapSettleTimer = null;
      }
    };

    const stopSnap = () => {
      clearSnapSettleTimer();
      isSnapping = false;
      if (snapRafId !== null) {
        window.cancelAnimationFrame(snapRafId);
        snapRafId = null;
      }
    };

    const stopMomentum = () => {
      if (momentumRafId !== null) {
        window.cancelAnimationFrame(momentumRafId);
        momentumRafId = null;
      }
    };

    const stopMotion = () => {
      stopMomentum();
      stopSnap();
    };

    const clearSuppressClick = () => {
      suppressNextClick = false;
      if (suppressTimer !== null) {
        window.clearTimeout(suppressTimer);
        suppressTimer = null;
      }
    };

    const getColumnPitch = (): number => {
      const canvas = gridCanvasRef.current;
      if (!canvas) return 0;
      const firstItem = canvas.querySelector<HTMLElement>(".movie-library-grid__item");
      if (!firstItem) return 0;
      const itemWidth = firstItem.offsetWidth || firstItem.getBoundingClientRect().width;
      if (itemWidth <= 0) return 0;
      const gapValue = Number.parseFloat(window.getComputedStyle(canvas).columnGap);
      const gapPx = Number.isFinite(gapValue) ? gapValue : 12;
      return itemWidth + gapPx;
    };

    const startGentleColumnSnap = () => {
      if (shouldReduceMotion || isDragging || isTouching) return;
      const maxScrollLeft = Math.max(0, grid.scrollWidth - grid.clientWidth);
      if (maxScrollLeft <= 4) return;
      const pitch = getColumnPitch();
      if (pitch <= 0) return;

      const currentLeft = grid.scrollLeft;
      const nearestColIndex = Math.round(currentLeft / pitch);
      let targetLeft = Math.min(maxScrollLeft, Math.max(0, nearestColIndex * pitch));
      if (Math.abs(maxScrollLeft - currentLeft) < Math.abs(targetLeft - currentLeft)) {
        targetLeft = maxScrollLeft;
      }

      const delta = targetLeft - currentLeft;
      if (Math.abs(delta) < 2) return;

      stopSnap();
      isSnapping = true;
      const fromLeft = currentLeft;
      const startedAt = performance.now();

      const stepSnap = (ts: number) => {
        const progress = Math.min(1, Math.max(0, (ts - startedAt) / GENTLE_SNAP_DURATION_MS));
        const eased = 1 - Math.pow(1 - progress, 3);
        grid.scrollLeft = fromLeft + delta * eased;
        lastSeenScrollLeft = grid.scrollLeft;

        if (progress < 1) {
          snapRafId = window.requestAnimationFrame(stepSnap);
        } else {
          grid.scrollLeft = targetLeft;
          lastSeenScrollLeft = grid.scrollLeft;
          isSnapping = false;
          snapRafId = null;
        }
      };

      snapRafId = window.requestAnimationFrame(stepSnap);
    };

    const scheduleGentleSnap = () => {
      if (shouldReduceMotion || isDragging || isTouching || isSnapping || momentumRafId !== null) {
        return;
      }
      if (grid.scrollWidth <= grid.clientWidth + 4) return;
      clearSnapSettleTimer();
      snapSettleTimer = window.setTimeout(() => {
        snapSettleTimer = null;
        startGentleColumnSnap();
      }, TOUCH_SNAP_SETTLE_MS);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;

      const totalDx = e.clientX - startX;
      const totalDy = e.clientY - startY;

      if (!isDragging) {
        if (Math.hypot(totalDx, totalDy) < DRAG_THRESHOLD_PX) return;
        isDragging = true;
        grid.dataset.dragging = "true";
      }

      e.preventDefault();

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      const instVy = (lastY - e.clientY) / dt;
      const instVx = (lastX - e.clientX) / dt;
      vy = vy * 0.4 + instVy * 0.6;
      vx = vx * 0.4 + instVx * 0.6;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTime = now;

      grid.scrollTop = startScrollTop - totalDy;
      if (grid.scrollWidth > grid.clientWidth) {
        grid.scrollLeft = startScrollLeft - totalDx;
        lastSeenScrollLeft = grid.scrollLeft;
      }
    };

    const startMomentum = (initialVx: number, initialVy: number) => {
      if (shouldReduceMotion) return;
      stopMotion();
      let curVx = initialVx;
      let curVy = initialVy;
      let prevTs = performance.now();

      const step = (ts: number) => {
        const frameDt = Math.min(32, Math.max(1, ts - prevTs));
        prevTs = ts;

        const prevTop = grid.scrollTop;
        const prevLeft = grid.scrollLeft;

        if (Math.abs(curVy) >= MOMENTUM_STOP_VELOCITY) {
          grid.scrollTop = prevTop + curVy * frameDt;
        }
        if (Math.abs(curVx) >= MOMENTUM_STOP_VELOCITY && grid.scrollWidth > grid.clientWidth) {
          grid.scrollLeft = prevLeft + curVx * frameDt;
          lastSeenScrollLeft = grid.scrollLeft;
        }

        const decay = Math.pow(0.92, frameDt / 16);
        curVy *= decay;
        curVx *= decay;

        const movedY = Math.abs(grid.scrollTop - prevTop) > 0.1;
        const movedX = Math.abs(grid.scrollLeft - prevLeft) > 0.1;
        if (
          (!movedY && !movedX) ||
          (Math.abs(curVy) < MOMENTUM_STOP_VELOCITY && Math.abs(curVx) < MOMENTUM_STOP_VELOCITY)
        ) {
          momentumRafId = null;
          startGentleColumnSnap();
          return;
        }
        momentumRafId = window.requestAnimationFrame(step);
      };

      momentumRafId = window.requestAnimationFrame(step);
    };

    const detachWindowListeners = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
    };

    const handlePointerEnd = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      detachWindowListeners();

      if (!isDragging) return;
      isDragging = false;
      delete grid.dataset.dragging;

      clearSuppressClick();
      suppressNextClick = true;
      suppressTimer = window.setTimeout(() => {
        suppressNextClick = false;
        suppressTimer = null;
      }, 160);

      const sinceLastMove = performance.now() - lastTime;
      if (
        sinceLastMove < 90 &&
        (Math.abs(vy) > MOMENTUM_MIN_VELOCITY || Math.abs(vx) > MOMENTUM_MIN_VELOCITY)
      ) {
        startMomentum(vx, vy);
      } else {
        startGentleColumnSnap();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      if (e.target instanceof Element && e.target.closest(DRAG_SCROLL_BLOCKED_SELECTOR)) {
        return;
      }

      stopMotion();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTime = performance.now();
      startScrollLeft = grid.scrollLeft;
      startScrollTop = grid.scrollTop;
      vx = 0;
      vy = 0;
      isDragging = false;

      window.addEventListener("pointermove", handlePointerMove, { passive: false });
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
    };

    const handleTouchStart = () => {
      isTouching = true;
      stopMotion();
    };

    const handleTouchEnd = () => {
      isTouching = false;
      scheduleGentleSnap();
    };

    const handleGridScroll = () => {
      if (isSnapping) return;
      const nextLeft = grid.scrollLeft;
      if (Math.abs(nextLeft - lastSeenScrollLeft) < 0.5) return;
      lastSeenScrollLeft = nextLeft;
      if (!isDragging && !isTouching && momentumRafId === null) {
        scheduleGentleSnap();
      }
    };

    const handleGridScrollEnd = () => {
      if (isSnapping || isDragging || isTouching || momentumRafId !== null) return;
      clearSnapSettleTimer();
      startGentleColumnSnap();
    };

    const handleClickCapture = (e: MouseEvent) => {
      if (!suppressNextClick) return;
      clearSuppressClick();
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDragStart = (e: DragEvent) => {
      if (e.target instanceof Element && e.target.closest(DRAG_SCROLL_BLOCKED_SELECTOR)) {
        return;
      }
      e.preventDefault();
    };

    grid.addEventListener("pointerdown", handlePointerDown);
    grid.addEventListener("touchstart", handleTouchStart, { passive: true });
    grid.addEventListener("touchend", handleTouchEnd, { passive: true });
    grid.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    grid.addEventListener("scroll", handleGridScroll, { passive: true });
    grid.addEventListener("scrollend", handleGridScrollEnd, { passive: true });
    grid.addEventListener("click", handleClickCapture, true);
    grid.addEventListener("dragstart", handleDragStart);
    grid.addEventListener("wheel", stopMotion, { passive: true });

    return () => {
      stopMotion();
      clearSuppressClick();
      detachWindowListeners();
      delete grid.dataset.dragging;
      grid.removeEventListener("pointerdown", handlePointerDown);
      grid.removeEventListener("touchstart", handleTouchStart);
      grid.removeEventListener("touchend", handleTouchEnd);
      grid.removeEventListener("touchcancel", handleTouchEnd);
      grid.removeEventListener("scroll", handleGridScroll);
      grid.removeEventListener("scrollend", handleGridScrollEnd);
      grid.removeEventListener("click", handleClickCapture, true);
      grid.removeEventListener("dragstart", handleDragStart);
      grid.removeEventListener("wheel", stopMotion);
    };
  }, [view, collectionState, unifiedCards.length, shouldReduceMotion]);

  // Smoothly center a newly opened inline movie booklet inside a horizontally pannable mobile grid.
  const latestOpenMovieId = openMovieIds[openMovieIds.length - 1] ?? null;
  React.useEffect(() => {
    if (!latestOpenMovieId || view !== "grid" || typeof window === "undefined") return;
    const grid = gridContainerRef.current;
    const canvas = gridCanvasRef.current;
    if (!grid || !canvas || grid.scrollWidth <= grid.clientWidth + 4) return;

    const frameId = window.requestAnimationFrame(() => {
      const targetItem = canvas.querySelector<HTMLElement>(
        `[data-movie-id="${CSS.escape(latestOpenMovieId)}"]`,
      )?.closest<HTMLElement>(".movie-library-grid__item");
      if (!targetItem) return;
      const gridRect = grid.getBoundingClientRect();
      const itemRect = targetItem.getBoundingClientRect();
      const desiredLeft =
        grid.scrollLeft + (itemRect.left - gridRect.left) - (gridRect.width - itemRect.width) / 2;
      const maxScrollLeft = Math.max(0, grid.scrollWidth - grid.clientWidth);
      const clampedLeft = Math.min(maxScrollLeft, Math.max(0, desiredLeft));
      if (typeof grid.scrollTo === "function") {
        grid.scrollTo({
          left: clampedLeft,
          behavior: shouldReduceMotion ? "auto" : "smooth",
        });
      } else {
        grid.scrollLeft = clampedLeft;
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [latestOpenMovieId, view, shouldReduceMotion]);

  const mobileGridColumns = computeMobileGridColumns(unifiedCards.length);

  // ── Full section body ─────────────────────────────────────────────────────
  return (
    <div
      className="unified-wall-content simple-library"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: isMobile ? spacing.md : spacing.lg,
      }}
    >
      <div
        ref={wallContainerRef}
        className={isMobile ? "movies-wall-container movies-wall-container--mobile" : "movies-wall-container"}
        data-show-badges={showBadges}
        data-dim-watched={dimWatched}
        style={{ position: "relative", width: "100%", height: "100%", flex: 1, overflow: "hidden", borderRadius: 0 }}
      >
        <LibrarySearch
          onOpenMovie={(movieId) => {
            const movie = allMovies.find((item) => item.id === movieId);
            if (!movie) return;
            setWallFilters(DEFAULT_MOVIE_WALL_FILTERS);
            openMovieDetails(movie);
          }}
          searchQuery={wallFilters.query ?? ""}
          searchResultCount={filteredMovies.length}
          libraryCount={allMovies.length}
          selectedMovieId={openMovieIds[openMovieIds.length - 1] ?? null}
          onSearchQueryChange={(query) => setWallFilters((filters) => ({ ...filters, query }))}
          viewSlot={<SettingsSwitch label="Moving wall" checked={view === "wall"} onChange={(on) => changeView(on ? "wall" : "grid")} />}
          soundSlot={<SettingsSwitch label="Menu sounds" checked={soundsOn} silent onChange={setXmbSoundsEnabled} />}
          badgeSlot={<SettingsSwitch label="Poster badges" checked={showBadges} onChange={setShowBadges} />}
          dimSlot={<SettingsSwitch label="Dim watched" checked={dimWatched} onChange={setDimWatched} />}
          renderFilterSlot={(settings) => (
            <MovieWallFilters
              movies={allMovies}
              filters={wallFilters}
              resultCount={filteredMovies.length}
              onChange={setWallFilters}
              hasSearch={false}
              settingsSlot={settings}
            />
          )}
        />

        {collectionState === "loading" ? <OrbitLoader /> : unifiedCards.length > 0 ? (
          view === "grid" ? (
            <div
              ref={gridContainerRef}
              className="movie-library-grid"
              aria-label="Movie grid"
              data-tv-focus-boundary="workspace-grid"
            >
              <div
                ref={gridCanvasRef}
                className="movie-library-grid__canvas"
                data-mobile-pan={mobileGridColumns > 2 ? "true" : "false"}
                style={
                  {
                    "--mobile-grid-cols": String(mobileGridColumns),
                  } as React.CSSProperties
                }
              >
                {unifiedCards.map((card, index) => {
                  const cardMovie = React.isValidElement(card)
                    ? (card.props as { movie?: Movie })?.movie
                    : undefined;
                  const isBookletOpen = Boolean(
                    cardMovie && openMovieSet.has(cardMovie.id),
                  );
                  const isBookletClosing = Boolean(
                    cardMovie && closingMovieSet.has(cardMovie.id),
                  );
                  const itemKey = gridItemKeys[index];
                  const itemClassName = [
                    "movie-library-grid__item",
                    isBookletOpen && !isBookletClosing
                      ? "movie-library-grid__item--booklet-open"
                      : "",
                    isBookletOpen && isBookletClosing
                      ? "movie-library-grid__item--booklet-closing"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  const skipEntrance =
                    Boolean(shouldReduceMotion) ||
                    Boolean(cardMovie && bookletClosedIds.has(cardMovie.id));
                  const entranceDelay =
                    cardMovie && successMovieId === cardMovie.id
                      ? 0
                      : Math.min(index, isTv ? 10 : 14) * (isTv ? 0.016 : 0.018);
                  return (
                    <div
                      ref={registerGridElement(itemKey)}
                      className={itemClassName}
                      key={itemKey}
                      data-grid-item-key={itemKey}
                    >
                      {cardMovie && isBookletOpen ? (
                        renderInlineBooklet(cardMovie)
                      ) : (
                        <motion.div
                          key={`card-motion-${itemKey}`}
                          className="movie-library-grid__card-motion"
                          initial={skipEntrance ? false : CARD_ENTRANCE_INITIAL}
                          animate={CARD_ENTRANCE_ANIMATE}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : { ...CARD_ENTRANCE_SPRING, delay: entranceDelay }
                          }
                        >
                          {card}
                        </motion.div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <DriftWall
                items={unifiedCards}
                columns={dynamicColumns}
                tileWidth={tileWidth}
                tileHeight={tileHeight}
                gap={gap}
                tilt={0}
                turn={0}
                roll={0}
                perspective={1000}
                depth={0}
                speed={isTv ? 22 : isMobile ? 22 : 32}
                direction="up"
                variance={0}
                parallax={0}
                lift={24}
                fade={0.08}
                dim={0.96}
                overlayColor="#060010"
                radius={isMobile ? 10 : 12}
                pauseOnHover
                grayscale={false}
                onTileClick={handleTileClick}
                scrollStorageKey="movies-workspace-wall"
                isPaused={false}
              />
              {openWallMovies.length > 0 ? (
                <div
                  className="movie-wall-booklet-deck"
                  aria-label="Open movie booklets"
                >
                  {openWallMovies.map((movie) => (
                    <div
                      key={`wall-booklet-${movie.id}`}
                      className="movie-wall-booklet-deck__item"
                    >
                      {renderInlineBooklet(movie)}
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )
        ) : (
          <CollectionEmptyState
            padding={isMobile ? spacing.md : spacing["3xl"]}
            className="poster-wall-empty"
          >
            <MoviesEmptyIllustration />
            <strong>{wallPlaceholder.title}</strong>
            <span>{wallPlaceholder.detail}</span>
            {wallPlaceholder.action === "clear" ? (
              <button
                type="button"
                className="movie-wall-filters__empty-reset"
                onClick={() => setWallFilters(DEFAULT_MOVIE_WALL_FILTERS)}
              >
                Clear filters
              </button>
            ) : null}
            {wallPlaceholder.action === "retry" && onRetryLoad ? (
              <button
                type="button"
                className="movie-wall-filters__empty-reset"
                onClick={() => onRetryLoad()}
              >
                Try again
              </button>
            ) : null}
          </CollectionEmptyState>
        )}

        {openMovieIds.length > 0 ? (
          <div
            className="movie-booklets-floating-bar"
            role="status"
            aria-live="polite"
          >
            <span className="movie-booklets-floating-bar__count">
              {openMovieIds.length === 1
                ? "1 booklet open"
                : `${openMovieIds.length} booklets open`}
            </span>
            <button
              type="button"
              className="movie-booklets-floating-bar__close-all"
              onClick={() => {
                playXmbCue("cancel");
                closeAllMovieBooklets();
              }}
              aria-label="Close all open movie booklets"
            >
              Close all <kbd>Esc</kbd>
            </button>
          </div>
        ) : null}
      </div>

      {editMovie ? (
        <MovieEditModal
          movie={editMovie}
          isOpen={Boolean(editMovie)}
          isMobile={isMobile}
          onClose={() => setEditMovie(null)}
          onSubmit={async (updates) => {
            await actions.editMovie(editMovie.id, updates);
            setEditMovie(null);
          }}
          onDelete={() => {
            onDeleteRequest(editMovie);
            setEditMovie(null);
          }}
        />
      ) : null}
    </div>
  );
};

