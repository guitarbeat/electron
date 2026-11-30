/* eslint-disable react-refresh/only-export-components */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useMovies } from "@/hooks/useLibraryData";
import { useUser, useViewport } from "@/app/providerContexts";
import { colors, spacing } from "@/theme/tokens";
import { resolvePosterUrl } from "@/utils";
import type { Movie, User } from "@/shared/types";
const MovieDetailsModal = React.lazy(() =>
  import("@/components/movies").then((m) => ({ default: m.MovieDetailsModal })),
);

interface SpinWheelGameProps {
  onSpinningChange?: (isSpinning: boolean) => void;
}

const SpinWheelGame: React.FC<SpinWheelGameProps> = ({ onSpinningChange }) => {
  const { currentUser, activeUsers = [] } = useUser();
  const { isTv } = useViewport();
  const { movies, isLoading, toggleWatched } = useMovies(currentUser, false);

  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);
  const [modalMovie, setModalMovie] = useState<Movie | null>(null);
  const [isTogglingWatched, setIsTogglingWatched] = useState(false);
  const [mode, setMode] = useState<SpinMode>("all");
  const [selectedPoolIdSet, setSelectedPoolIdSet] = useState<Set<string>>(
    new Set(),
  );
  const spinTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current !== null) {
        window.clearTimeout(spinTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onSpinningChange?.(isSpinning);
  }, [isSpinning, onSpinningChange]);

  useEffect(() => {
    return () => {
      onSpinningChange?.(false);
    };
  }, [onSpinningChange]);

  useEffect(() => {
    if (
      selectedMovieId &&
      !movies.some((movie) => movie.id === selectedMovieId)
    ) {
      setSelectedMovieId(null);
    }
  }, [movies, selectedMovieId]);

  const candidates = useMemo(
    () => getSpinCandidates(movies, mode),
    [mode, movies],
  );
  const spinPool = useMemo(
    () => getSpinPool(movies, mode, selectedPoolIdSet),
    [mode, movies, selectedPoolIdSet],
  );
  const isSubsetActive = selectedPoolIdSet.size > 0;

  useEffect(() => {
    const candidateIds = new Set(candidates.map((movie) => movie.id));
    setSelectedPoolIdSet((current) => {
      const next = new Set<string>();
      let changed = false;
      current.forEach((id) => {
        if (candidateIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : current;
    });
  }, [candidates]);

  const selectedMovie = useMemo(
    () => movies.find((movie) => movie.id === selectedMovieId) || null,
    [movies, selectedMovieId],
  );

  const gradient = useMemo(
    () => buildSpinWheelGradient(spinPool.length),
    [spinPool.length],
  );
  const segmentAngle = spinPool.length > 0 ? 360 / spinPool.length : 0;
  const candidatePreviewMovies = useMemo(() => candidates, [candidates]);

  const handleSpin = () => {
    if (isSpinning || spinPool.length === 0) return;

    setSelectedMovieId(null);

    const outcome = computeSpinOutcome(spinPool, rotation);
    if (!outcome) return;

    setIsSpinning(true);
    setRotation(outcome.nextRotation);

    if (spinTimeoutRef.current !== null) {
      window.clearTimeout(spinTimeoutRef.current);
    }

    spinTimeoutRef.current = window.setTimeout(() => {
      setSelectedMovieId(outcome.winner.id);
      setIsSpinning(false);
      spinTimeoutRef.current = null;
    }, 4200);
  };

  const togglePoolSelection = (movieId: string) => {
    setSelectedPoolIdSet((current) => {
      const next = new Set(current);
      if (next.has(movieId)) next.delete(movieId);
      else next.add(movieId);
      return next;
    });
  };

  const toggleWatchedForUser = async (user: User) => {
    if (!selectedMovie || isTogglingWatched) return;
    setIsTogglingWatched(true);
    try {
      await toggleWatched(selectedMovie.id, user);
    } finally {
      setIsTogglingWatched(false);
    }
  };

  const handleOpenDetails = (movie: Movie) => {
    if (isSpinning) return;
    setModalMovie(movie);
  };

  const renderPoster = (movie: Movie, className: string, clickable = true) => {
    const isActuallyClickable = clickable && !isSpinning;
    const activePosterUrl = resolvePosterUrl(movie.posterUrl, movie.id || movie.title);
    const posterContent = (
      <img
        src={activePosterUrl}
        alt={`${movie.title} poster`}
        className={className}
        loading="lazy"
        decoding="async"
      />
    );

    if (!isActuallyClickable) return posterContent;

    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          handleOpenDetails(movie);
        }}
        className={`${className}-click-wrapper`}
        style={{ cursor: "pointer" }}
        title={`Click for more details about "${movie.title}"`}
        role="button"
        aria-label={`Open details for ${movie.title}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleOpenDetails(movie);
          }
        }}
      >
        {posterContent}
      </div>
    );
  };

  const selectedMovieStatus =
    selectedMovie?.watchedBy.length === 2
      ? "Watched by both"
      : selectedMovie?.watchedBy.length === 1
        ? `Watched by ${selectedMovie.watchedBy[0]}`
        : "Unwatched";

  const emptyStateMessage = isLoading
    ? "Loading movies..."
    : movies.length === 0
      ? "Add movies to spin the wheel."
      : null;

  const triggerLabel = isSpinning
    ? "..."
    : spinPool.length === 0
      ? "Wait"
      : "Spin";

  return (
    <div
      className="spin-wheel-shell"
      style={{ padding: spacing.md, color: colors.textPrimary }}
    >
      <div className="spin-wheel-summary">
        <div className="spin-wheel-summary__item">
          <span className="spin-wheel-summary__label">Pool</span>
          <strong className="spin-wheel-summary__value">
            {mode === "queue" ? "Queue Only" : "All Movies"}
          </strong>
        </div>
        <div className="spin-wheel-summary__item">
          <span className="spin-wheel-summary__label">Candidates</span>
          <strong className="spin-wheel-summary__value">
            {spinPool.length} title{spinPool.length === 1 ? "" : "s"}
          </strong>
        </div>
        <div className="spin-wheel-summary__item">
          <span className="spin-wheel-summary__label">State</span>
          <strong className="spin-wheel-summary__value">
            {isSpinning ? "Locked In" : selectedMovie ? "Winner Ready" : "Idle"}
          </strong>
        </div>
      </div>

      <div
        className="spin-wheel-mode-bar"
        role="group"
        aria-label="Spin wheel pool"
      >
        <button
          type="button"
          className={`spin-wheel-mode-pill ${mode === "queue" ? "spin-wheel-mode-pill--active" : ""}`}
          onClick={() => setMode("queue")}
          disabled={isSpinning || isLoading}
          aria-pressed={mode === "queue"}
        >
          Queue
        </button>
        <button
          type="button"
          className={`spin-wheel-mode-pill ${mode === "all" ? "spin-wheel-mode-pill--active" : ""}`}
          onClick={() => setMode("all")}
          disabled={isSpinning || isLoading}
          aria-pressed={mode === "all"}
        >
          All Movies
        </button>
      </div>

      <div className="spin-wheel-stage">
        <div
          className={`spin-wheel-wrapper ${isSpinning ? "spin-wheel-wrapper--spinning" : ""} ${
            selectedMovie ? "spin-wheel-wrapper--result" : ""
          }`}
        >
          <div className="spin-marker" />
          <div
            className="spin-wheel-container"
            role="button"
            tabIndex={0}
            onClick={handleSpin}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleSpin();
              }
            }}
            aria-label={
              isSpinning
                ? "Spinning"
                : (emptyStateMessage ?? "Spin the wheel")
            }
            title={
              isSpinning
                ? "Spinning..."
                : spinPool.length === 0
                  ? "Pool empty"
                  : "Click to spin!"
            }
            style={{
              cursor: isSpinning
                ? "wait"
                : spinPool.length === 0
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            <div
              className="spin-wheel-rotor"
              style={{
                transform: `translate3d(0, 0, 0) rotate(${rotation}deg)`,
                willChange: isSpinning ? "transform" : "auto",
                backfaceVisibility: "hidden",
                WebkitBackfaceVisibility: "hidden",
                transition: isSpinning
                  ? "transform 4.2s cubic-bezier(0.12, 0.85, 0.18, 1)"
                  : "transform 0.4s ease",
              }}
            >
              <div className="spin-wheel" style={{ background: gradient }} />
              <div className="spin-wheel-gloss" />
              {spinPool.map((movie, index) => {
                const angle = segmentAngle * index + segmentAngle / 2;
                const isFlipped = angle > 90 && angle < 270;

                return (
                  <div
                    key={movie.id}
                    className="spin-wheel-segment"
                    style={
                      {
                        "--segment-angle": `${angle}deg`,
                        "--segment-count": `${Math.max(spinPool.length, 1)}`,
                      } as React.CSSProperties
                    }
                  >
                    <div
                      className={`spin-wheel-segment__content ${
                        isFlipped ? "spin-wheel-segment__content--flipped" : ""
                      }`}
                    >
                      {renderPoster(movie, "spin-wheel-segment__poster", false)}
                      <span className="spin-wheel-segment__title">
                        {movie.title}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="spin-wheel-rim" />
            <div className="spin-hub" />
            <button
              type="button"
              className="spin-wheel-trigger"
              onClick={(e) => {
                e.stopPropagation();
                handleSpin();
              }}
              disabled={isSpinning || isLoading || spinPool.length === 0}
              aria-label={
                isSpinning
                  ? "Spinning"
                  : (emptyStateMessage ?? "Spin the wheel")
              }
            >
              <span className="spin-wheel-trigger__label">
                {triggerLabel}
              </span>
              <span className="spin-wheel-trigger__subtext">
                {isSpinning
                  ? "Locked"
                  : emptyStateMessage
                    ? "Load"
                    : "Launch"}
              </span>
            </button>
          </div>
          {isTv && (
            <div
              style={{
                textAlign: "center",
                marginTop: "12px",
                fontSize: "0.9rem",
                color: "#ffb703",
                fontWeight: 600,
              }}
            >
              Press SELECT / OK on remote to Spin
            </div>
          )}
        </div>

        <div className="spin-wheel-panel">
          {selectedMovie ? (
            <div className="result-display-container spin-wheel-panel__card spin-wheel-panel__card--result">
              <p className="spin-wheel-panel__eyebrow">
                Tonight&apos;s Pick
              </p>
              <h3 className="current-movie-title current-movie-title--result">
                {selectedMovie.title}
              </h3>
              <p className="spin-wheel-panel__meta">
                {selectedMovie.year || "Unknown year"}{" "}
                {selectedMovie.genre ? `· ${selectedMovie.genre}` : ""}
              </p>
              <p className="spin-wheel-panel__status">
                {selectedMovieStatus}
              </p>
              {renderPoster(selectedMovie, "spin-wheel-panel__poster")}
              {selectedMovie.plot ? (
                <p className="spin-wheel-panel__copy">
                  {selectedMovie.plot}
                </p>
              ) : null}
              {currentUser || activeUsers.length > 0 ? (
                <div className="flex gap-2 w-full mt-2">
                  {(["Aaron", "Electra"] as User[]).map((user) => {
                    const isWatched = selectedMovie.watchedBy.includes(user);
                    return (
                      <Button
                        key={user}
                        variant={isWatched ? "danger" : "primary"}
                        size="sm"
                        isLoading={isTogglingWatched}
                        disabled={isTogglingWatched}
                        onClick={() => void toggleWatchedForUser(user)}
                        className={`spin-result-action flex-1 ${
                          isWatched
                            ? "spin-result-action--undo"
                            : "spin-result-action--mark"
                        }`}
                      >
                        {isWatched ? `${user} Watched` : `Mark ${user}`}
                      </Button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="spin-wheel-panel__card spin-wheel-panel__card--info">
              <p className="spin-wheel-panel__eyebrow">
                {isSpinning ? "Spinning Now" : "Wheel Loaded"}
              </p>
              <h3 className="spin-wheel-panel__title">
                {emptyStateMessage ? "Wheel Offline" : "Movie Night Roulette"}
              </h3>
              <p className="spin-wheel-panel__copy">
                {emptyStateMessage ??
                  `The wheel is loaded with ${spinPool.length} ${
                    mode === "queue" ? "queue" : "total"
                  } titles. Tap the center button and let it decide.`}
              </p>

              {candidatePreviewMovies.length > 0 ? (
                <div
                  className="spin-wheel-preview-strip"
                  aria-label="Candidate preview"
                  style={{
                    display: "grid",
                    gridAutoFlow: "column",
                    gridAutoColumns: "4.5rem",
                    gap: "0.5rem",
                    overflowX: "auto",
                    paddingBottom: "0.15rem",
                  }}
                >
                  {candidatePreviewMovies.map((movie) => {
                    const isSelected = selectedPoolIdSet.has(movie.id);

                    return (
                      <button
                        key={movie.id}
                        type="button"
                        onClick={() => togglePoolSelection(movie.id)}
                        onDoubleClick={() => setModalMovie(movie)}
                        aria-label={movie.title}
                        aria-pressed={isSelected}
                        title={movie.title}
                        style={{
                          appearance: "none",
                          border: "none",
                          padding: 0,
                          background: "transparent",
                          cursor: "pointer",
                          opacity: isSelected || !isSubsetActive ? 1 : 0.5,
                          transform: isSelected
                            ? "translateY(-2px) scale(1.02)"
                            : "scale(0.98)",
                          transition:
                            "transform 0.18s ease, opacity 0.18s ease, box-shadow 0.18s ease",
                        }}
                      >
                        <div
                          style={{
                            width: "4.5rem",
                            aspectRatio: "2 / 3",
                            borderRadius: 12,
                            overflow: "hidden",
                            boxShadow: isSelected
                              ? "0 0 0 2px var(--color-accent), 0 14px 24px rgba(0,0,0,0.35)"
                              : "0 10px 18px rgba(0,0,0,0.25)",
                          }}
                        >
                          {renderPoster(
                            movie,
                            "spin-wheel-preview-strip__poster",
                            false,
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}

          <div className="spin-wheel-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedMovieId(null)}
              disabled={isSpinning || !selectedMovieId}
              className="spin-wheel-action"
              title={
                isSpinning
                  ? "Cannot clear while spinning"
                  : !selectedMovieId
                    ? "No result to clear"
                    : "Clear current result"
              }
            >
              Clear Result
            </Button>
          </div>
        </div>
      </div>

      {modalMovie && (
        <React.Suspense fallback={null}>
          <MovieDetailsModal
            movie={modalMovie}
            isOpen={!!modalMovie}
            currentUser={currentUser}
            activeUsers={activeUsers}
            onToggleWatched={
              currentUser ? () => toggleWatchedForUser(currentUser) : undefined
            }
            onToggleUserWatched={
              currentUser || activeUsers.length > 0
                ? toggleWatchedForUser
                : undefined
            }
            isWatchedByCurrentUser={Boolean(
              currentUser && modalMovie.watchedBy.includes(currentUser),
            )}
            onClose={() => setModalMovie(null)}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default SpinWheelGame;

export const getUnwatchedCandidatePool = <T extends { watchedBy: unknown[] }>(
  items: T[],
): T[] => {
  const queue = items.filter((item) => item.watchedBy.length < 2);
  return queue.length > 0 ? queue : items;
};

export const selectCandidateSubset = <T extends { id: string }>(
  candidates: T[],
  selectedIds: ReadonlySet<string>,
): T[] => {
  if (selectedIds.size === 0) return candidates;
  const selected = candidates.filter((candidate) =>
    selectedIds.has(candidate.id),
  );
  return selected.length > 0 ? selected : candidates;
};

export const SEGMENT_COLORS = [
  "#ff7ea8",
  "#6ad6ff",
  "#ffd166",
  "#7ee08c",
  "#c7a0ff",
  "#ff9f68",
];
export const SPIN_TURNS = 6;

export type SpinMode = "queue" | "all";

export interface SpinOutcome {
  targetIndex: number;
  nextRotation: number;
  winner: Movie;
}

export const getSpinCandidates = (movies: Movie[], mode: SpinMode): Movie[] => {
  if (mode === "all") {
    return movies;
  }

  return getUnwatchedCandidatePool(movies);
};

export const getSpinPool = (
  movies: Movie[],
  mode: SpinMode,
  selectedMovieIds: ReadonlySet<string> = new Set<string>(),
): Movie[] => {
  const candidates = getSpinCandidates(movies, mode);
  return selectCandidateSubset(candidates, selectedMovieIds);
};

export const buildSpinWheelGradient = (
  segmentCount: number,
  segmentColors: readonly string[] = SEGMENT_COLORS,
): string => {
  if (segmentCount <= 0) {
    return "conic-gradient(#444, #222)";
  }

  const step = 360 / segmentCount;
  const parts = Array.from({ length: segmentCount }, (_, index) => {
    const start = Math.round(index * step);
    const end = Math.round((index + 1) * step);
    return `${segmentColors[index % segmentColors.length]} ${start}deg ${end}deg`;
  });

  return `conic-gradient(${parts.join(", ")})`;
};

const secureRandom = () => {
  const cryptoObj =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    const array = new Uint32Array(1);
    cryptoObj.getRandomValues(array);
    return array[0] / 4294967296;
  }
  throw new Error(
    "Secure random number generation is not supported in this environment.",
  );
};

export const computeSpinOutcome = (
  candidates: Movie[],
  currentRotation: number,
  randomSource: () => number = secureRandom,
): SpinOutcome | null => {
  if (candidates.length === 0) {
    return null;
  }

  const targetIndex = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(randomSource() * candidates.length)),
  );
  const step = 360 / candidates.length;
  const targetCenterDeg = targetIndex * step + step / 2;
  const normalizedTarget = (360 - targetCenterDeg + 360) % 360;

  // Calculate forward rotation delta required from current position to reach normalizedTarget
  const currentMod = ((currentRotation % 360) + 360) % 360;
  let forwardDelta = (normalizedTarget - currentMod) % 360;
  if (forwardDelta <= 0) forwardDelta += 360;

  return {
    targetIndex,
    nextRotation: currentRotation + 360 * SPIN_TURNS + forwardDelta,
    winner: candidates[targetIndex],
  };
};
