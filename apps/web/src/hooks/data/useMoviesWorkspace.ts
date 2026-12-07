import { useCallback, useMemo, useRef, useState } from "react";
import type { Movie, MovieSuggestion, User } from "@/shared/types";
import type { MovieAutocompleteResult } from "@/services/metadata";
import { useToast } from "@/app/providerContexts";
import {
  buildCollectionSections,
  getWorkspaceCollectionState,
} from "@/utils/browser";
import { isMockMode } from "@/services/state/mocks";
import { useMovies } from "./useMovies";
import { useSuggestions } from "./useSuggestions";

const MOCK_MODE_DELAY_MS = 800;

export interface UseMoviesWorkspaceOptions {
  currentUser?: User | null;
  isPaused?: boolean;
  focusSearchInput?: () => void;
}

export const useMoviesWorkspace = (
  optionsOrUser?: User | null | UseMoviesWorkspaceOptions,
  legacyOptions?: { isPaused?: boolean },
) => {
  let currentUser: User | null = null;
  let isPaused = false;

  if (
    optionsOrUser &&
    typeof optionsOrUser === "object" &&
    !("id" in optionsOrUser && "name" in optionsOrUser)
  ) {
    const opts = optionsOrUser as UseMoviesWorkspaceOptions;
    currentUser = opts.currentUser ?? null;
    isPaused = opts.isPaused ?? false;
  } else {
    currentUser = (optionsOrUser as User | null) ?? null;
    isPaused = legacyOptions?.isPaused ?? false;
  }

  const { showToast } = useToast();

  const moviesState = useMovies(currentUser, isPaused);
  const suggestionsState = useSuggestions(isPaused);

  // Search & top controls state
  const [searchQuery, setSearchQuery] = useState("");
  const [guestName, setGuestName] = useState("");
  const [selectedAutocompleteResult, setSelectedAutocompleteResult] =
    useState<MovieAutocompleteResult | null>(null);
  const [recommendationReason, setRecommendationReason] = useState("");
  const [isRecommendationComposerOpen, setIsRecommendationComposerOpen] =
    useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isSubmittingRecommendation, setIsSubmittingRecommendation] =
    useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);

  // UI modal / deletion state
  const [movieToDelete, setMovieToDelete] = useState<Movie | null>(null);
  const [successMovieId, setSuccessMovieId] = useState<string | null>(null);
  const [processingSuggestionId, setProcessingSuggestionId] = useState<
    string | null
  >(null);
  const previousMoviesRef = useRef<Movie[] | null>(null);

  const resetRecommendationComposer = useCallback(() => {
    setIsRecommendationComposerOpen(false);
    setRecommendationReason("");
    setSuggestionError(null);
  }, []);

  const openRecommendationComposer = useCallback(() => {
    setIsRecommendationComposerOpen(true);
    setSuggestionError(null);
  }, []);

  const handleRecommendationReasonChange = useCallback((val: string) => {
    setRecommendationReason(val);
    if (val.trim().length > 0) {
      setSuggestionError(null);
    }
  }, []);

  const handleAddAction = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsAdding(true);
    try {
      await moviesState.addMovie(
        searchQuery,
        selectedAutocompleteResult
          ? {
              imdbID: selectedAutocompleteResult.imdbID,
              type: selectedAutocompleteResult.type,
            }
          : undefined,
      );
      setSearchQuery("");
      setSelectedAutocompleteResult(null);
      showToast({ message: `Added "${searchQuery}"`, type: "info" });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : "Failed to add movie",
        type: "error",
      });
    } finally {
      setIsAdding(false);
    }
  }, [searchQuery, selectedAutocompleteResult, moviesState, showToast]);

  const handleSubmitRecommendation = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setIsSubmittingRecommendation(true);
    setSuggestionError(null);
    try {
      await suggestionsState.addSuggestion(
        searchQuery,
        recommendationReason,
        guestName,
        selectedAutocompleteResult
          ? {
              imdbID: selectedAutocompleteResult.imdbID,
              type: selectedAutocompleteResult.type,
            }
          : undefined,
      );
      showToast({
        message: `Suggested "${searchQuery}"`,
        type: "success",
      });
      setSearchQuery("");
      setSelectedAutocompleteResult(null);
      resetRecommendationComposer();
    } catch (err) {
      setSuggestionError(
        err instanceof Error ? err.message : "Failed to submit recommendation",
      );
    } finally {
      setIsSubmittingRecommendation(false);
    }
  }, [
    searchQuery,
    recommendationReason,
    guestName,
    selectedAutocompleteResult,
    suggestionsState,
    showToast,
    resetRecommendationComposer,
  ]);

  const handleAcceptSuggestion = useCallback(
    async (suggestionOrId: MovieSuggestion | string) => {
      if (!currentUser) {
        showToast({
          message: "Please select a profile to accept suggestions",
          type: "error",
        });
        return;
      }

      const suggestion =
        typeof suggestionOrId === "string"
          ? suggestionsState.suggestions.find(
              (s: MovieSuggestion) => s.id === suggestionOrId,
            )
          : suggestionOrId;

      if (!suggestion) return;
      setProcessingSuggestionId(suggestion.id);
      try {
        if (isMockMode()) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, MOCK_MODE_DELAY_MS),
          );
        }

        await suggestionsState.acceptSuggestion(suggestion.id, currentUser);

        await moviesState.addMovie(
          suggestion.title,
          suggestion.imdbID
            ? { imdbID: suggestion.imdbID, type: suggestion.type ?? "movie" }
            : undefined,
        );

        showToast({
          message: `Accepted "${suggestion.title}" suggestion`,
          type: "info",
        });
      } catch (err) {
        showToast({
          message:
            err instanceof Error ? err.message : "Failed to accept suggestion",
          type: "error",
        });
      } finally {
        setProcessingSuggestionId(null);
      }
    },
    [currentUser, moviesState, showToast, suggestionsState],
  );

  const handleRejectSuggestion = useCallback(
    async (suggestionOrId: MovieSuggestion | string) => {
      if (!currentUser) {
        showToast({
          message: "Please select a profile to reject suggestions",
          type: "error",
        });
        return;
      }

      const id =
        typeof suggestionOrId === "string" ? suggestionOrId : suggestionOrId.id;
      const target = suggestionsState.suggestions.find(
        (s: MovieSuggestion) => s.id === id,
      );
      if (!target) return;

      setProcessingSuggestionId(id);
      try {
        if (isMockMode()) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, MOCK_MODE_DELAY_MS),
          );
        }

        await suggestionsState.rejectSuggestion(id, currentUser);

        showToast({
          message: `Rejected "${target.title}" suggestion`,
          type: "info",
        });
      } catch (err) {
        showToast({
          message:
            err instanceof Error ? err.message : "Failed to reject suggestion",
          type: "error",
        });
      } finally {
        setProcessingSuggestionId(null);
      }
    },
    [currentUser, showToast, suggestionsState],
  );

  const confirmDelete = useCallback(async () => {
    if (!movieToDelete) return;
    const target = movieToDelete;
    setMovieToDelete(null);
    try {
      await moviesState.deleteMovie(target.id);
      showToast({
        message: `Removed "${target.title}"`,
        type: "info",
        actionLabel: "Undo",
        onAction: async () => {
          try {
            await moviesState.restoreMovie(target);
          } catch (restoreErr) {
            showToast({
              message:
                restoreErr instanceof Error
                  ? restoreErr.message
                  : `Could not restore "${target.title}"`,
              type: "error",
            });
          }
        },
      });
    } catch (err) {
      showToast({
        message:
          err instanceof Error
            ? err.message
            : `Could not remove "${target.title}"`,
        type: "error",
      });
    }
  }, [movieToDelete, moviesState, showToast]);

  const setToast = useCallback(
    (opts: { message: string; type?: "info" | "success" | "error" }) => {
      showToast({ message: opts.message, type: opts.type ?? "info" });
    },
    [showToast],
  );

  const { queue: watchQueue, completed: watchedMovies } = useMemo(
    () =>
      buildCollectionSections(
        moviesState.movies,
        [],
        (movie) => movie.watchedBy.length === 2,
      ),
    [moviesState.movies],
  );

  const collectionState = useMemo(
    () =>
      getWorkspaceCollectionState({
        itemCount: moviesState.movies.length,
        suggestionCount: suggestionsState.pendingSuggestions.length,
        isLoadingItems: moviesState.isLoading,
        isLoadingSuggestions: suggestionsState.isLoading,
      }),
    [
      moviesState.isLoading,
      moviesState.movies.length,
      suggestionsState.isLoading,
      suggestionsState.pendingSuggestions.length,
    ],
  );

  return {
    ...moviesState,
    searchQuery,
    setSearchQuery,
    isAdding,
    movieToDelete,
    setMovieToDelete,
    setToast,
    successMovieId,
    setSuccessMovieId,
    suggestionError,
    isRecommendationComposerOpen,
    recommendationReason,
    guestName,
    setGuestName,
    selectedAutocompleteResult,
    setSelectedAutocompleteResult,
    resetRecommendationComposer,
    handleRecommendationReasonChange,
    openRecommendationComposer,
    handleAddAction,
    handleSubmitRecommendation,
    handleAcceptSuggestion,
    handleRejectSuggestion,
    confirmDelete,
    processingSuggestionId,
    isSubmittingRecommendation,
    previousMoviesRef,
    watchQueue,
    watchedMovies,
    collectionState,
    pendingCount: suggestionsState.pendingSuggestions.length,
    suggestions: suggestionsState.suggestions,
    pendingSuggestions: suggestionsState.pendingSuggestions,
    isSuggestionsLoading: suggestionsState.isLoading,
    isMoviesWorkspaceDegraded: moviesState.isDegraded,
    isMoviesWorkspaceSyncBlocked: moviesState.isSyncBlocked,
    moviesWorkspaceSyncWarning: moviesState.syncWarning,
    retryMoviesWorkspaceSync: moviesState.retrySync,
    handleAddMovie: handleAddAction,
    handleToggleWatched: moviesState.toggleWatched,
    handleDeleteMovie: moviesState.deleteMovie,
  };
};
