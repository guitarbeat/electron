



import React from "react";
import { createPortal } from "react-dom";
import { motion, useDragControls } from "motion/react";
import { trapFocusOnTab } from "@/components/ui/uiUtils";
import type {
  Movie,
  User,
} from "@/shared/types";

import {
  useModalBase,
} from "@/components/ui";

import { useFeatureFonts } from "@/hooks/ui/useFeatureFonts";
import { mediaBreakpoints, useMediaQuery } from "@/hooks/ui/useMediaQuery";
import {
  formatMemoryTimestamp,
} from "@/utils";

import {
  clampMovieTransitionOrigin,
  getMovieDialogMetrics,
  getMovieWatchStatus,
  isTvSeries,
  PosterHero,
  MetadataHeader,
  MovieTransitionOrigin,
} from "./shared";

interface MovieDetailsModalProps {
  movie: Movie;
  isOpen: boolean;
  origin?: MovieTransitionOrigin | null;
  container?: HTMLElement | null;
  contained?: boolean;
  currentUser?: User | null;
  activeUsers?: User[];
  onToggleWatched?: () => void | Promise<void>;
  onToggleUserWatched?: (user: User) => void | Promise<void>;
  isWatchedByCurrentUser?: boolean;
  isUpdatingWatchStatus?: boolean;
  onEdit?: () => void;
  onClose: () => void;
}

export const MovieDetailsModal: React.FC<MovieDetailsModalProps> = ({
  movie,
  isOpen,
  origin,
  container,
  contained = false,
  activeUsers = [],
  onToggleWatched,
  onToggleUserWatched,
  isWatchedByCurrentUser = false,
  isUpdatingWatchStatus = false,
  onEdit,
  onClose,
}) => {
  const isMobile = useMediaQuery(mediaBreakpoints.sm);
  const [hasPosterError, setHasPosterError] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(false);
  const [isEntering, setIsEntering] = React.useState(false);
  const closeTimeoutRef = React.useRef<number | null>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  const dragControls = useDragControls();
  const { dialogRef, close } = useModalBase(
    isVisible,
    onClose,
  );

  useFeatureFonts();

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    setHasPosterError(false);
  }, [movie.posterUrl, movie.customPosterUrl]);

  React.useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current =
        document.activeElement as HTMLElement | null;
      setIsVisible(true);
      setIsEntering(false);
      let frame2: number | undefined;
      const frame = window.requestAnimationFrame(() => {
        frame2 = window.requestAnimationFrame(() => {
          setIsEntering(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(frame);
        if (frame2) window.cancelAnimationFrame(frame2);
      };
    }

    if (!isVisible) return undefined;

    setIsEntering(false);
    closeTimeoutRef.current = window.setTimeout(() => {
      setIsVisible(false);
    }, 180);

    return () => {
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, [isOpen, isVisible]);

  React.useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    if (!contained && !container) {
      document.body.style.overflow = "hidden";
    }
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        /* Trap focus within the modal (WCAG 2.1 SC 2.4.3 Focus Order) */
        trapFocusOnTab(event, dialogRef.current);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      if (!contained && !container) {
        document.body.style.overflow = previousOverflow;
      }
      /* Restore focus on modal close to maintain logical flow (WCAG 2.1 SC 2.4.3) */
      previouslyFocusedRef.current?.focus();
    };
  }, [close, dialogRef, isOpen, contained, container]);

  const originDelta = React.useMemo(() => {
    if (!origin || typeof window === "undefined") {
      return { dx: 0, dy: 0, scale: 0.85 };
    }
    const originCenterX = origin.left + origin.width / 2;
    const originCenterY = origin.top + origin.height / 2;
    
    let targetCenterX = window.innerWidth / 2;
    let targetCenterY = window.innerHeight / 2;

    if (container) {
      const containerRect = container.getBoundingClientRect();
      targetCenterX = containerRect.left + containerRect.width / 2;
      targetCenterY = containerRect.top + containerRect.height / 2;
    }

    const bookWidth = isMobile ? 180 : 280;
    const scale = Math.min(Math.max(origin.width / bookWidth, 0.35), 0.95);
    return {
      dx: Math.round(originCenterX - targetCenterX),
      dy: Math.round(originCenterY - targetCenterY),
      scale,
    };
  }, [origin, isMobile, container]);

  if (!isVisible) {
    return null;
  }

  const metadataItems = [
    isTvSeries(movie) ? "TV Series" : "Movie",
    movie.year,
    movie.runtime,
    movie.genre?.split(",")[0]?.trim(),
    movie.category && movie.category !== "TV Series" ? movie.category : null,
    movie.director ? `Dir. ${movie.director}` : null,
  ].filter(Boolean) as string[];

  const watchStatus = getMovieWatchStatus(movie);
  const source = clampMovieTransitionOrigin(origin ?? null);
  const { targetWidth, targetHeight } = getMovieDialogMetrics(isMobile, container);

  const scaleX =
    origin && targetWidth > 0
      ? Math.min(Math.max(origin.width / targetWidth, 0.18), 1)
      : 0.32;
  const scaleY =
    origin && targetHeight > 0
      ? Math.min(Math.max(origin.height / targetHeight, 0.18), 1)
      : 0.32;

  const isContainedMode = contained || Boolean(container);

  const handleOutsidePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        '[data-movie-details-interactive="true"], .movie-details-modal__close',
      )
    ) {
      return;
    }
    close();
  };

  const modalContent = (
    <div
      className={`movie-details-modal${isEntering ? " is-open" : ""}${isContainedMode ? " movie-details-modal--contained" : ""}`}
      style={
        {
          "--movie-origin-top": source.top,
          "--movie-origin-left": source.left,
          "--movie-origin-width": source.width,
          "--movie-origin-height": source.height,
          "--movie-origin-scale-x": String(scaleX),
          "--movie-origin-scale-y": String(scaleY),
          "--movie-origin-dx": `${originDelta.dx}px`,
          "--movie-origin-dy": `${originDelta.dy}px`,
          "--movie-origin-scale": String(originDelta.scale),
        } as React.CSSProperties
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-details-title"
      onPointerDown={handleOutsidePointerDown}
    >
      <button
        type="button"
        className="movie-details-modal__backdrop"
        onClick={close}
        aria-label={`Close details for ${movie.title}`}
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`movie-details-modal__dialog${isMobile ? " movie-details-modal__dialog--mobile" : ""}`}
      >
        <button
          type="button"
          onClick={close}
          className="movie-details-modal__close z-50"
          aria-label="Close details"
        >
          ✕
        </button>
        <motion.div 
          className="movie-details-modal__surface"
          drag={isMobile ? "y" : false}
          dragListener={false}
          dragControls={dragControls}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.8 }}
          onDragEnd={(_e, info) => {
            if (info.offset.y > 120 || info.velocity.y > 400) {
              close();
            }
          }}
        >
          {isMobile && (
            <div 
              className="absolute top-0 left-0 right-0 h-8 flex items-center justify-center z-50 touch-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => dragControls.start(e)}
            >
              <div className="w-10 h-1.5 bg-white/30 rounded-full" />
            </div>
          )}
          {/* Poster Hero Side */}
          <PosterHero
            movie={movie}
            watchStatusLabel={watchStatus.label}
            hasPosterError={hasPosterError}
            onPosterError={() => setHasPosterError(true)}
            isMobile={isMobile}
            metadataItems={metadataItems}
            watchStatus={watchStatus}
            isWatchedByCurrentUser={isWatchedByCurrentUser}
            isUpdatingWatchStatus={isUpdatingWatchStatus}
            onToggleWatched={onToggleWatched}
            onToggleUserWatched={onToggleUserWatched}
            activeUsers={activeUsers}
            onEdit={onEdit}
            onClose={close}
            isOpen={isOpen}
          />
          {/* Main Details Body (Mobile Only) */}
          {isMobile && (
            <div
              className="movie-details-modal__content"
              data-movie-details-interactive="true"
            >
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
              {/* Overview / Plot Section */}
              {movie.plot && (
                <section
                  className="movie-details-modal__section"
                  aria-labelledby="movie-overview-heading"
                >
                  <h3
                    id="movie-overview-heading"
                    className="movie-details-modal__section-label"
                  >
                    Overview
                  </h3>
                  <p className="movie-details-modal__plot">{movie.plot}</p>
                </section>
              )}
              {/* Footer Status Metadata */}
              <footer className="movie-details-modal__footer">
                <span>
                  Catalog item added {formatMemoryTimestamp(movie.createdAt)}
                </span>
                <span>
                  {movie.watchedBy.length === 2
                    ? "Watched by Aaron & Electra"
                    : movie.watchedBy.length === 1
                      ? `Watched by ${movie.watchedBy[0]}`
                      : (movie.watchingBy?.length ?? 0) > 0
                        ? `Watching: ${movie.watchingBy?.join(" & ")}`
                      : "Not watched yet"}
                </span>
              </footer>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );

  return container ? createPortal(modalContent, container) : createPortal(modalContent, document.body);
};
