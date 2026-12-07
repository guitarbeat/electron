import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Movie, User } from "@/shared/types";
import {
  fetchMovieMetadata,
  type MovieAutocompleteResult,
  type MovieMetadata,
} from "@/services/metadata";
import {
  concurrentMap,
  findMovieByNormalizedTitle,
  isValidUrl,
  MAX_MOVIE_TITLE_LENGTH,
  sanitizeInput,
  scheduleIdleWork,
} from "@/utils/core";
import { normalizeImdbId } from "@/utils/browser";
import { cacheWatchlistPosters } from "@/services/posterCache";
import { useCollection } from "./useCollection";

const POLLING_INTERVAL = 15000;
const AUTO_SYNC_IDLE_DELAY_MS = 500;
const AUTO_SYNC_CONCURRENCY_LIMIT = 5;

const extractSafeMetadata = (metadata: MovieMetadata): Partial<Movie> => {
  const {
    poster,
    year,
    plot,
    imdbRating,
    imdbID,
    runtime,
    genre,
    director,
    actors,
    type,
  } = metadata;
  const result: Partial<Movie> = {};
  const imdbId = normalizeImdbId(imdbID);
  if (imdbId) result.imdbID = imdbId;
  if (poster && isValidUrl(poster)) result.posterUrl = poster;
  if (year) result.year = year;
  if (plot) result.plot = sanitizeInput(plot);
  if (imdbRating) result.imdbRating = imdbRating;
  if (runtime) result.runtime = runtime;
  if (genre && Array.isArray(genre))
    result.genre = sanitizeInput(genre.join(", "));
  if (director) result.director = sanitizeInput(director);
  if (actors?.length) result.actors = sanitizeInput(actors.join(", "));
  if (type === "series" || type === "movie" || type === "youtube")
    result.mediaType = type;
  if (type === "series") result.category = "TV Series";
  return result;
};

const validateMovieTitle = (title: string): string => {
  const cleanTitle = sanitizeInput(title);
  if (!cleanTitle) {
    throw new Error("Movie title cannot be empty");
  }
  if (cleanTitle.length > MAX_MOVIE_TITLE_LENGTH) {
    throw new Error(
      `Movie title exceeds maximum length of ${MAX_MOVIE_TITLE_LENGTH} characters`,
    );
  }
  return cleanTitle;
};

const sortMovies = (movies: Movie[]): Movie[] =>
  [...movies].sort((a, b) => {
    const aWatchedByBoth = a.watchedBy.length === 2;
    const bWatchedByBoth = b.watchedBy.length === 2;

    if (aWatchedByBoth && !bWatchedByBoth) {
      return 1;
    }
    if (!aWatchedByBoth && bWatchedByBoth) {
      return -1;
    }

    if (b.createdAt > a.createdAt) return 1;
    if (b.createdAt < a.createdAt) return -1;
    return 0;
  });

export const useMovies = (
  currentUser: User | null,
  isPaused: boolean = false,
) => {
  const {
    data: movies,
    isLoading,
    isSubmitting,
    error,
    isDegraded,
    isSyncBlocked,
    syncWarning,
    refresh,
    retrySync,
    performMutation,
  } = useCollection<Movie>("movies", currentUser, {
    pollingInterval: POLLING_INTERVAL,
    isPaused,
  });

  const hasAutoSyncedRef = useRef(false);
  const isRefreshingMetadataRef = useRef(false);
  const moviesRef = useRef(movies);
  moviesRef.current = movies;

  useEffect(() => {
    if (movies && movies.length > 0) {
      void cacheWatchlistPosters(movies);
    }
  }, [movies]);

  const performMutationIfMoviePresent = useCallback(
    async (
      movieId: string,
      op: string,
      payload: unknown,
      buildOptimistic: (current: Movie[]) => Movie[],
    ): Promise<boolean> => {
      const current = moviesRef.current;
      if (!current.some((m: Movie) => m.id === movieId)) {
        return false;
      }
      await performMutation(op, payload, buildOptimistic(current));
      return true;
    },
    [performMutation],
  );

  const updateMovieMetadata = useCallback(
    async (movie: Movie, searchTerm?: string) => {
      const metadata = await fetchMovieMetadata(
        searchTerm || movie.title,
        movie.mediaType,
      );
      const safeMetadata = extractSafeMetadata(metadata);
      if (Object.keys(safeMetadata).length === 0) {
        return false;
      }

      return performMutationIfMoviePresent(
        movie.id,
        "update_metadata",
        {
          movieId: movie.id,
          metadata: safeMetadata,
        },
        (current) =>
          current.map((entry) =>
            entry.id === movie.id ? { ...entry, ...safeMetadata } : entry,
          ),
      );
    },
    [performMutationIfMoviePresent],
  );

  const addMovie = useCallback(
    async (
      title: string,
      selectedResult?: Pick<MovieAutocompleteResult, "imdbID" | "type">,
    ) => {
      if (!currentUser) {
        throw new Error("Profile required");
      }

      const cleanTitle = validateMovieTitle(title);

      if (findMovieByNormalizedTitle(movies, cleanTitle)) {
        throw new Error(`"${cleanTitle}" is already in your movie list.`);
      }

      const newMovie: Movie = {
        id: crypto.randomUUID(),
        title: cleanTitle,
        addedBy: currentUser,
        watchedBy: [],
        createdAt: new Date().toISOString(),
        mediaType: selectedResult?.type,
        category: selectedResult?.type === "series" ? "TV Series" : undefined,
        ...(normalizeImdbId(selectedResult?.imdbID)
          ? { imdbID: normalizeImdbId(selectedResult?.imdbID)! }
          : {}),
      };

      await performMutation(
        "add_movie",
        {
          id: newMovie.id,
          title: newMovie.title,
          metadata: {
            mediaType: newMovie.mediaType,
            category: newMovie.category,
            imdbID: newMovie.imdbID,
          },
        },
        [...movies, newMovie],
      );

      void (async () => {
        try {
          const metadata = await fetchMovieMetadata(
            cleanTitle,
            selectedResult?.type,
            selectedResult?.imdbID,
          );
          const safeMetadata = extractSafeMetadata(metadata);
          if (Object.keys(safeMetadata).length === 0) {
            return;
          }

          await performMutationIfMoviePresent(
            newMovie.id,
            "update_metadata",
            {
              movieId: newMovie.id,
              metadata: safeMetadata,
            },
            (current) =>
              current.map((entry) =>
                entry.id === newMovie.id
                  ? { ...entry, ...safeMetadata }
                  : entry,
              ),
          );
        } catch {
          // Ignore non-critical metadata fetch errors
        }
      })();

      return newMovie;
    },
    [currentUser, movies, performMutation, performMutationIfMoviePresent],
  );

  const editMovie = useCallback(
    async (
      movieId: string,
      updates: {
        title: string;
        customPosterUrl?: string;
        mediaType?: "movie" | "series";
        category?: string;
      },
    ) => {
      if (!currentUser) {
        throw new Error("Profile required");
      }

      const currentMovie = movies.find((entry: Movie) => entry.id === movieId);
      if (!currentMovie) {
        throw new Error("Movie not found");
      }

      const cleanTitle = validateMovieTitle(updates.title);

      const optimisticMovies = movies.map((movie: Movie) =>
        movie.id === movieId
          ? {
              ...movie,
              title: cleanTitle,
              ...(updates.customPosterUrl !== undefined
                ? { customPosterUrl: updates.customPosterUrl || undefined }
                : {}),
              ...(updates.mediaType !== undefined
                ? { mediaType: updates.mediaType }
                : {}),
              ...(updates.category !== undefined
                ? { category: updates.category || undefined }
                : {}),
            }
          : movie,
      );

      await performMutation(
        "edit_movie",
        {
          movieId,
          title: cleanTitle,
          customPosterUrl: updates.customPosterUrl,
          mediaType: updates.mediaType,
          category: updates.category,
        },
        optimisticMovies,
      );

      void (async () => {
        try {
          const metadata = await fetchMovieMetadata(cleanTitle);
          const safeMetadata = extractSafeMetadata(metadata);
          if (Object.keys(safeMetadata).length === 0) {
            return;
          }

          await performMutationIfMoviePresent(
            movieId,
            "update_metadata",
            {
              movieId,
              metadata: safeMetadata,
            },
            (current) =>
              current.map((movie) =>
                movie.id === movieId
                  ? {
                      ...movie,
                      ...safeMetadata,
                    }
                  : movie,
              ),
          );
        } catch {
          // Ignore non-critical metadata fetch errors
        }
      })();
    },
    [currentUser, movies, performMutation, performMutationIfMoviePresent],
  );

  const toggleWatched = useCallback(
    async (movieId: string, targetUser?: User | "Both") => {
      if (!currentUser && !targetUser) {
        throw new Error("Profile required");
      }

      if (targetUser === "Both") {
        await performMutation(
          "toggle_watched",
          { movieId, targetUser: "Both" },
          movies.map((movie: Movie) => {
            if (movie.id !== movieId) {
              return movie;
            }
            const bothWatched =
              movie.watchedBy.includes("Aaron") &&
              movie.watchedBy.includes("Electra");
            return {
              ...movie,
              watchedBy: bothWatched ? [] : ["Aaron", "Electra"],
              watchingBy: [],
            };
          }),
        );
        return;
      }

      const userToToggle = targetUser || currentUser!;

      await performMutation(
        "toggle_watched",
        { movieId, targetUser: userToToggle },
        movies.map((movie: Movie) => {
          if (movie.id !== movieId) {
            return movie;
          }

          return {
            ...movie,
            watchedBy: movie.watchingBy?.includes(userToToggle)
              ? [...movie.watchedBy, userToToggle]
              : movie.watchedBy.includes(userToToggle)
                ? movie.watchedBy.filter((user: User) => user !== userToToggle)
                : movie.watchedBy,
            watchingBy: movie.watchedBy.includes(userToToggle)
              ? (movie.watchingBy ?? []).filter((user) => user !== userToToggle)
              : movie.watchingBy?.includes(userToToggle)
                ? movie.watchingBy.filter((user) => user !== userToToggle)
                : [...(movie.watchingBy ?? []), userToToggle],
          };
        }),
      );
    },
    [currentUser, movies, performMutation],
  );

  const deleteMovie = useCallback(
    async (movieId: string) => {
      await performMutation(
        "delete_movie",
        { movieId },
        movies.filter((movie: Movie) => movie.id !== movieId),
      );
    },
    [movies, performMutation],
  );

  const restoreMovie = useCallback(
    async (movie: Movie) => {
      await performMutation("restore_movie", { movie }, [...movies, movie]);
    },
    [movies, performMutation],
  );

  const manualMetadataUpdate = useCallback(
    async (movieId: string, searchTerm?: string) => {
      const movie = movies.find((entry: Movie) => entry.id === movieId);
      if (!movie) {
        return false;
      }

      return updateMovieMetadata(movie, searchTerm);
    },
    [movies, updateMovieMetadata],
  );

  const refreshAllMetadata = useCallback(async () => {
    if (!currentUser || isSubmitting || isRefreshingMetadataRef.current) {
      return false;
    }

    isRefreshingMetadataRef.current = true;
    try {
      const latestMovies = [...movies];
      const refreshed = await concurrentMap(latestMovies, 5, async (movie) => {
        try {
          const metadata = await fetchMovieMetadata(
            movie.title,
            movie.mediaType,
          );
          return { movieId: movie.id, metadata: extractSafeMetadata(metadata) };
        } catch {
          return { movieId: movie.id, metadata: {} };
        }
      });

      const currentMovieIds = new Set(moviesRef.current.map((m: Movie) => m.id));
      const validUpdates = refreshed.filter(
        (update) =>
          Object.keys(update.metadata).length > 0 &&
          currentMovieIds.has(update.movieId),
      );

      const updatesMap = new Map<string, Partial<Movie>>(
        validUpdates.map((update) => [update.movieId, update.metadata]),
      );
      const optimisticMovies = latestMovies.map((movie: Movie) => {
        const metadataUpdate = updatesMap.get(movie.id);
        return metadataUpdate ? { ...movie, ...metadataUpdate } : movie;
      });

      if (validUpdates.length > 0) {
        await performMutation(
          "update_metadata",
          { items: validUpdates },
          optimisticMovies,
        );
      }

      refresh();
      return true;
    } finally {
      isRefreshingMetadataRef.current = false;
    }
  }, [currentUser, isSubmitting, movies, performMutation, refresh]);

  const autoSyncMetadata = useCallback(async () => {
    if (
      !currentUser ||
      hasAutoSyncedRef.current ||
      movies.length === 0 ||
      isSubmitting
    ) {
      return;
    }

    const moviesMissingMetadata = movies.filter(
      (m: Movie) => !m.posterUrl || !m.plot || !m.year,
    );
    if (moviesMissingMetadata.length === 0) {
      hasAutoSyncedRef.current = true;
      return;
    }

    hasAutoSyncedRef.current = true;

    await new Promise<void>((resolve) => {
      scheduleIdleWork(resolve, AUTO_SYNC_IDLE_DELAY_MS);
    });

    await concurrentMap(
      moviesMissingMetadata,
      AUTO_SYNC_CONCURRENCY_LIMIT,
      async (movie: Movie) => {
        if (!currentUser) return;
        try {
          await updateMovieMetadata(movie);
        } catch {
          // Ignore non-critical metadata fetch errors
        }
      },
    );
  }, [currentUser, isSubmitting, movies, updateMovieMetadata]);

  useEffect(() => {
    if (
      currentUser &&
      !isLoading &&
      movies.length > 0 &&
      !hasAutoSyncedRef.current
    ) {
      void autoSyncMetadata();
    }
  }, [autoSyncMetadata, currentUser, isLoading, movies]);

  const sortedMovies = useMemo(() => sortMovies(movies), [movies]);

  return {
    movies: sortedMovies,
    isLoading,
    error,
    isSubmitting,
    isDegraded,
    isSyncBlocked,
    syncWarning,
    addMovie,
    editMovie,
    toggleWatched,
    deleteMovie,
    restoreMovie,
    refresh,
    retrySync,
    updateMovieMetadata,
    manualMetadataUpdate,
    refreshAllMetadata,
  };
};
