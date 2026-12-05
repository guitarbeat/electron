import { MovieDetailsModal } from "./MovieDetailsModal";
import { MovieEditModal } from "./MovieEditModal";

import React from "react";
import type {
  Movie,
  User,
} from "@/shared/types";

import {
  MediaPoster,
  MediaCardPosterWrap,
  MediaCardWatcherStack,
  CardTiltShell,
  CardTiltSheen,
  Card,
} from "@/components/ui";

import {
  getErrorMessage,
  consoleError,
} from "@/utils";

import {
MovieTransitionOrigin
} from "./shared";

interface MovieCardProps {
  movie: Movie;
  currentUser: User | null;
  activeUsers?: User[];
  onToggle: (user?: User) => void | Promise<void>;
  onToggleError?: (message: string) => void;
  onDelete: () => void;
  onEditMetadata?: (updates: {
    title: string;
    customPosterUrl?: string;
    mediaType?: "movie" | "series";
    category?: string;
  }) => Promise<void>;
  isHighlighted?: boolean;
  isCompact?: boolean;
  priorityPoster?: boolean;
  onOpenDetails?: (movie: Movie, origin?: MovieTransitionOrigin | null) => void;
  showBadges?: boolean;
  dimWatched?: boolean;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  currentUser,
  activeUsers = [],
  onToggle,
  onToggleError,
  onDelete,
  onEditMetadata,
  isHighlighted = false,
  isCompact = false,
  priorityPoster = false,
  onOpenDetails,
  showBadges = true,
  dimWatched = true,
}) => {
  const [isTitleEditorOpen, setIsTitleEditorOpen] = React.useState(false);
  const [isTitleVisible, setIsTitleVisible] = React.useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [detailsOrigin, setDetailsOrigin] =
    React.useState<MovieTransitionOrigin | null>(null);
  const [isUpdating, setIsUpdating] = React.useState(false);
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const posterRef = React.useRef<HTMLDivElement | null>(null);
  const isMobile = isCompact;
  const isGuest = !currentUser && activeUsers.length === 0;

  const handleOpenDetails = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    const rect =
      posterRef.current?.getBoundingClientRect() ??
      cardRef.current?.getBoundingClientRect();
    const origin = rect
      ? {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        }
      : null;
    if (origin) {
      setDetailsOrigin(origin);
    }
    setIsTitleVisible(true);
    if (onOpenDetails) {
      onOpenDetails(movie, origin);
    } else {
      setIsDetailsOpen(true);
    }
  };

  const handlePosterClick = (e?: React.MouseEvent) => {
    handleOpenDetails(e);
  };

  React.useEffect(() => {
    if (!isTitleVisible || isDetailsOpen) {
      return;
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) {
        setIsTitleVisible(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isDetailsOpen, isTitleVisible]);

  const handleToggle = async () => {
    if (isGuest) {
      return;
    }

    setIsUpdating(true);
    try {
      await onToggle();
    } catch (error) {
      consoleError("Failed to toggle watched status", error);
      onToggleError?.(
        getErrorMessage(error, "Failed to update watched status."),
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleUser = async (user: User) => {
    if (isGuest) {
      return;
    }

    setIsUpdating(true);
    try {
      await onToggle(user);
    } catch (error) {
      consoleError("Failed to toggle watched status", error);
      onToggleError?.(
        getErrorMessage(error, "Failed to update watched status."),
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const watchingCount = movie.watchingBy?.length ?? 0;
  const watchedCount = movie.watchedBy.length;
  const isWatching = watchingCount > 0;
  const isWatched = !isWatching && watchedCount > 0;
  const isBothWatched = watchedCount >= 2;
  const watchState: "unwatched" | "watching" | "watched" | "watched-both" =
    isWatching
      ? "watching"
      : isWatched
        ? isBothWatched
          ? "watched-both"
          : "watched"
        : "unwatched";

  return (
    <>
      <div
        className={`movie-item-container movie-item-container--${watchState} ${isHighlighted ? "movie-item-container--highlighted" : ""} ${isTitleVisible ? "movie-item-container--title-visible" : ""} ${isDetailsOpen ? "movie-item-container--details-open" : ""}`}
        data-movie-id={movie.id}
        data-watch-state={watchState}
        data-show-badges={showBadges}
        data-dim-watched={dimWatched}
        aria-label={`${movie.title}${movie.year ? ` (${movie.year})` : ""}`}
      >
        <CardTiltShell disabled={isCompact}>
          <Card
            ref={cardRef}
            variant="default"
            className={`movie-item-card movie-item-card--${watchState} chroma-card`}
            data-added-by={movie.addedBy}
            data-watch-state={watchState}
            data-show-badges={showBadges}
            data-dim-watched={dimWatched}
            style={{
              padding: 0,
              overflow: "hidden",
            }}
          >
            <CardTiltSheen />
            <MediaCardPosterWrap
              ref={posterRef}
              className="movie-item-poster-wrap"
            >
              <MediaPoster
                title={movie.title}
                posterUrl={movie.customPosterUrl || movie.posterUrl}
                year={movie.year}
                id={movie.id}
                priority={priorityPoster}
              />

              {showBadges && watchState !== "unwatched" && (
                <MediaCardWatcherStack
                  watchers={movie.watchedBy}
                  watching={movie.watchingBy}
                  className="movie-item-watchers"
                />
              )}

              <div className="movie-item-caption" aria-hidden="true">
                <span className="movie-item-caption__title">{movie.title}</span>
                {movie.year || movie.imdbRating ? (
                  <span className="movie-item-caption__meta">
                    {[
                      movie.year ? String(movie.year) : null,
                      movie.imdbRating && movie.imdbRating !== "N/A" ? `★ ${movie.imdbRating}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                className="movie-item-details-hit-area"
                onClick={handlePosterClick}
                aria-expanded={isDetailsOpen}
                aria-label={`View details for "${movie.title}"`}
                aria-haspopup="dialog"
              />
            </MediaCardPosterWrap>
          </Card>
        </CardTiltShell>
      </div>

      {onEditMetadata ? (
        <MovieEditModal
          movie={movie}
          isOpen={isTitleEditorOpen}
          isMobile={isMobile}
          onClose={() => setIsTitleEditorOpen(false)}
          onSubmit={onEditMetadata}
          onDelete={onDelete}
        />
      ) : null}

      <React.Suspense fallback={null}>
        <MovieDetailsModal
          movie={movie}
          isOpen={isDetailsOpen}
          origin={detailsOrigin}
          currentUser={currentUser}
          activeUsers={activeUsers}
          onToggleWatched={!isGuest ? handleToggle : undefined}
          onToggleUserWatched={!isGuest ? handleToggleUser : undefined}
          isWatchedByCurrentUser={Boolean(
            currentUser && movie.watchedBy.includes(currentUser),
          )}
          isUpdatingWatchStatus={isUpdating}
          onEdit={
            onEditMetadata
              ? () => {
                  setIsTitleEditorOpen(true);
                }
              : undefined
          }
          onClose={() => setIsDetailsOpen(false)}
        />
      </React.Suspense>
    </>
  );
};
