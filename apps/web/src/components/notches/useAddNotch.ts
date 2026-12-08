import type React from "react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useExclusiveNotch } from "@/app/dynamicNotch";
import { useNotchContext, useNotchSlot } from "@/app/notchContextValue";
import { useToast, useUser } from "@/app/providerContexts";
import { useProfileSelection } from "@/app/providers";
import { useMovies, useSuggestions } from "@/hooks/useLibraryData";
import {
  fetchOmdbMetadataCached,
  getCachedMovieAutocomplete,
  searchMovieAutocomplete,
  type MovieAutocompleteResult,
} from "@/services/metadata";
import {
  MOVIE_AUTOCOMPLETE_DEBOUNCE_MS,
  MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH,
} from "@/components/movies/shared";
import {
  useAutocompleteFocusBoundary,
  useWorkspaceAutocompleteDismiss,
  useWorkspaceAutocompleteNavigation,
  useWorkspaceSearchInputHandle,
} from "@/components/ui/uiUtils";
import { concurrentMap } from "@/utils/core";
import {
  buildLibraryAutocompleteRows,
  librarySubmitLabel,
  normalizeLibraryQuery,
  resolveLibrarySubmitKind,
  type LibraryAutocompleteRow,
  type LibrarySelection,
  type LibrarySubmitKind,
} from "@/components/library/libraryUtils";

export interface UseAddNotchOptions {
  isSearchExpanded: boolean;
  onSearchExpandedChange: (expanded: boolean) => void;
  onOpenMovie: (movieId: string) => void;
  autocompleteRegionRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Encapsulates all state, OMDb catalog autocomplete fetching, IMDb rating enrichment,
 * and submission/recommendation flows for the Top-Right Add notch.
 */
export function useAddNotch({
  isSearchExpanded,
  onSearchExpandedChange,
  onOpenMovie,
  autocompleteRegionRef,
}: UseAddNotchOptions) {
  const {
    motion: { triggerMovieSelectPulse },
  } = useNotchContext();
  const [query, setQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [isAddExpanded, setIsAddExpanded] = useState(false);
  const [catalogRatings, setCatalogRatings] = useState<Record<string, string>>(
    {},
  );
  const [selection, setSelection] = useState<LibrarySelection>(null);
  const [movieResults, setMovieResults] = useState<MovieAutocompleteResult[]>(
    [],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showRecommend, setShowRecommend] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [recommendReason, setRecommendReason] = useState("");

  const addTriggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const dropdownInteractionPendingRef = useRef(false);
  const listId = useId();
  const addInputId = useId();

  const { currentUser } = useUser();
  const { showToast } = useToast();
  const { movies, addMovie, deleteMovie } = useMovies(currentUser);
  const { addSuggestion } = useSuggestions();
  const { requestLogin } = useProfileSelection();

  const {
    activeIndex,
    setActiveIndex,
    resetActiveIndex,
    moveActiveIndex,
    getEnterSelectionIndex,
  } = useWorkspaceAutocompleteNavigation();

  const trimmed = query.trim();
  const normalized = normalizeLibraryQuery(query);
  const isGuest = !currentUser;

  const rows = useMemo(
    () =>
      buildLibraryAutocompleteRows({
        query: trimmed,
        movies,
        places: [],
        movieResults,
      }).filter(
        (row) =>
          row.selection?.kind !== "place-draft" &&
          row.selection?.kind !== "library-place",
      ),
    [movieResults, movies, trimmed],
  );

  const groupedRows = useMemo(() => {
    const groups: Array<{
      group: LibraryAutocompleteRow["group"];
      rows: LibraryAutocompleteRow[];
    }> = [];
    for (const row of rows) {
      const last = groups[groups.length - 1];
      if (last?.group === row.group) {
        last.rows.push(row);
      } else {
        groups.push({ group: row.group, rows: [row] });
      }
    }
    return groups;
  }, [rows]);

  const rawSubmitKind = resolveLibrarySubmitKind({
    query: trimmed,
    selection,
    movieResultCount: movieResults.length,
  });
  const submitKind: LibrarySubmitKind =
    rawSubmitKind === "place" || rawSubmitKind === "show-place"
      ? "movie"
      : rawSubmitKind;
  const primaryLabel = librarySubmitLabel(submitKind, isGuest);
  const hasQuery = trimmed.length > 0;
  const addExpanded =
    isAddExpanded || (Boolean(query) && !isSearchExpanded) || isBusy;
  const showPanel =
    isMounted &&
    (isLoading ||
      rows.length > 0 ||
      Boolean(fetchError) ||
      trimmed.length >= 2);

  const revealLibraryItem = useCallback(
    (item: LibrarySelection) => {
      if (item?.kind === "library-movie") onOpenMovie(item.movieId);
    },
    [onOpenMovie],
  );

  const hideAutocomplete = useCallback(() => {
    setIsOpen(false);
    resetActiveIndex();
    setIsMounted(false);
    setIsLoading(false);
  }, [resetActiveIndex]);

  const closeAddFromContext = useCallback(() => {
    setIsOpen(false);
    setIsMounted(false);
    setIsAddExpanded(false);
  }, []);

  useExclusiveNotch("add", isAddExpanded || isOpen, closeAddFromContext);
  useNotchSlot("add", {
    isOpen: addExpanded || isOpen,
    onClose: closeAddFromContext,
    panelOrigin: isOpen ? "add" : undefined,
  });

  useEffect(() => {
    if (currentUser) return;
    setShowRecommend(false);
    setGuestName("");
    setRecommendReason("");
  }, [currentUser]);

  const { onFocusCapture, onBlurCapture, clearFocusBoundaryCheck } =
    useAutocompleteFocusBoundary(autocompleteRegionRef, hideAutocomplete, {
      shouldSkipClose: () => dropdownInteractionPendingRef.current,
    });

  const focusAddInputHandle = useWorkspaceSearchInputHandle(inputRef);

  const focusAddInput = useCallback(() => {
    if (!currentUser) {
      requestLogin();
      return;
    }
    onSearchExpandedChange(false);
    setIsAddExpanded(true);
    window.requestAnimationFrame(focusAddInputHandle);
  }, [currentUser, focusAddInputHandle, onSearchExpandedChange, requestLogin]);

  const collapseAddNotch = useCallback(() => {
    hideAutocomplete();
    setIsFocused(false);
    setIsAddExpanded(false);
  }, [hideAutocomplete]);

  const seedFromSearch = useCallback(
    (seedTitle: string) => {
      const cleanSeed = seedTitle.trim();
      if (!currentUser) {
        requestLogin();
        return false;
      }
      if (cleanSeed) {
        setQuery(cleanSeed);
        setSelection(null);
        setActionError(null);
        setShowRecommend(false);
      }
      setIsAddExpanded(true);
      setIsFocused(true);
      window.requestAnimationFrame(focusAddInputHandle);
      return true;
    },
    [currentUser, focusAddInputHandle, requestLogin],
  );

  useWorkspaceAutocompleteDismiss(autocompleteRegionRef, () => {
    setIsFocused(false);
    if (!query && !isBusy) setIsAddExpanded(false);
    hideAutocomplete();
  });

  useEffect(() => {
    if (!isFocused) {
      hideAutocomplete();
      return;
    }
    if (
      selection?.kind === "movie-result" &&
      normalizeLibraryQuery(selection.title) === normalized
    ) {
      requestIdRef.current += 1;
      setIsOpen(false);
      setIsLoading(false);
      return;
    }
    if (normalized.length < MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH) {
      requestIdRef.current += 1;
      setMovieResults([]);
      setFetchError(null);
      setIsLoading(false);
      return;
    }

    const abortController = new AbortController();
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setIsMounted(true);
    setIsOpen(true);

    const cachedResults = getCachedMovieAutocomplete(trimmed);
    if (cachedResults) {
      setMovieResults(cachedResults);
      setIsLoading(false);
      setFetchError(null);
    } else {
      setIsLoading(true);
      setFetchError(null);
    }

    const timeoutId = window.setTimeout(async () => {
      try {
        const nextResults = await searchMovieAutocomplete(trimmed, {
          signal: abortController.signal,
        });
        if (
          requestIdRef.current !== requestId ||
          abortController.signal.aborted
        ) {
          return;
        }
        setMovieResults(nextResults);
        resetActiveIndex();
      } catch (error) {
        if (
          requestIdRef.current !== requestId ||
          abortController.signal.aborted
        ) {
          return;
        }
        if (!cachedResults) {
          setMovieResults([]);
          setFetchError(
            error instanceof Error && error.message
              ? error.message
              : "Suggestions are unavailable right now.",
          );
        }
      } finally {
        if (
          requestIdRef.current === requestId &&
          !abortController.signal.aborted
        ) {
          setIsLoading(false);
        }
      }
    }, MOVIE_AUTOCOMPLETE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
      abortController.abort();
    };
  }, [
    hideAutocomplete,
    isFocused,
    normalized,
    resetActiveIndex,
    selection,
    trimmed,
  ]);

  useEffect(() => {
    if (
      trimmed.length >= 2 &&
      isFocused &&
      !(
        selection?.kind === "movie-result" &&
        normalizeLibraryQuery(selection.title) === normalized
      )
    ) {
      setIsMounted(true);
      setIsOpen(true);
    }
  }, [isFocused, normalized, selection, trimmed.length]);

  useEffect(() => {
    if (!isFocused || !isOpen || isLoading) return;
    const controller = new AbortController();
    void concurrentMap(movieResults.slice(0, 6), 2, async (result) => {
      if (!result.imdbID || controller.signal.aborted) return;
      try {
        const metadata = await fetchOmdbMetadataCached(
          result.title,
          result.type,
          result.imdbID,
          controller.signal,
        );
        if (
          !controller.signal.aborted &&
          metadata.imdbRating &&
          metadata.imdbRating !== "N/A"
        ) {
          setCatalogRatings((ratings) => ({
            ...ratings,
            [result.imdbID!]: metadata.imdbRating!,
          }));
        }
      } catch {
        // Non-blocking rating fallback
      }
    });
    return () => controller.abort();
  }, [isFocused, isOpen, isLoading, movieResults]);

  const clearQuery = useCallback(() => {
    setQuery("");
    setSelection(null);
    setMovieResults([]);
    setActionError(null);
    setShowRecommend(false);
    hideAutocomplete();
  }, [hideAutocomplete]);

  const saveMovieEntry = useCallback(
    async (
      movieTitle: string,
      movieMeta?: Pick<MovieAutocompleteResult, "imdbID" | "type">,
    ) => {
      const cleanTitle = movieTitle.trim();
      if (isBusy || !cleanTitle) return;

      setIsBusy(true);
      setActionError(null);
      hideAutocomplete();

      try {
        if (isGuest) {
          const suggestion = await addSuggestion(
            cleanTitle,
            undefined,
            guestName.trim() || undefined,
            movieMeta,
          );
          showToast({
            message: `"${cleanTitle}" sent to movie suggestions as ${suggestion.suggestedBy}.`,
            type: "success",
          });
        } else {
          const added = await addMovie(cleanTitle, movieMeta);
          showToast({
            message: `"${cleanTitle}" added to movies!`,
            type: "success",
            actionLabel: "Undo",
            onAction: () => void deleteMovie(added.id),
          });
        }
        clearQuery();
        setIsAddExpanded(true);
        setIsFocused(true);
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Could not save that right now.";
        setActionError(message);
        showToast({ message, type: "error" });
      } finally {
        setIsBusy(false);
      }
    },
    [
      addMovie,
      addSuggestion,
      clearQuery,
      deleteMovie,
      guestName,
      hideAutocomplete,
      isBusy,
      isGuest,
      showToast,
    ],
  );

  const selectRow = useCallback(
    async (row: LibraryAutocompleteRow) => {
      triggerMovieSelectPulse();
      if (row.selection?.kind === "library-movie") {
        revealLibraryItem(row.selection);
        hideAutocomplete();
        clearQuery();
        return;
      }
      if (row.selection?.kind === "movie-result") {
        await saveMovieEntry(row.selection.title, {
          imdbID: row.selection.imdbID,
          type: row.selection.type,
        });
        return;
      }
      if (row.selection?.kind === "movie-draft") {
        await saveMovieEntry(row.selection.title || row.title);
        return;
      }

      setSelection(row.selection);
      setQuery(row.title);
      hideAutocomplete();
      inputRef.current?.focus();
    },
    [
      clearQuery,
      hideAutocomplete,
      revealLibraryItem,
      saveMovieEntry,
      triggerMovieSelectPulse,
    ],
  );

  const submitKindAction = useCallback(
    async (kind: LibrarySubmitKind) => {
      if (isBusy || !trimmed) return;

      if (kind === "show-movie" || kind === "show-place") {
        revealLibraryItem(selection);
        hideAutocomplete();
        return;
      }

      const movieTitle =
        selection?.kind === "movie-result" ? selection.title : trimmed;
      const movieMeta =
        selection?.kind === "movie-result"
          ? { imdbID: selection.imdbID, type: selection.type }
          : undefined;

      await saveMovieEntry(movieTitle, movieMeta);
    },
    [
      hideAutocomplete,
      isBusy,
      revealLibraryItem,
      saveMovieEntry,
      selection,
      trimmed,
    ],
  );

  const handlePrimary = useCallback(() => {
    void submitKindAction(submitKind);
  }, [submitKind, submitKindAction]);

  const handleRecommend = useCallback(async () => {
    if (isBusy || !trimmed) return;

    setIsBusy(true);
    setActionError(null);

    try {
      const movieTitle =
        selection?.kind === "movie-result" ? selection.title : trimmed;
      const movieMeta =
        selection?.kind === "movie-result"
          ? { imdbID: selection.imdbID, type: selection.type }
          : undefined;

      const suggestion = await addSuggestion(
        movieTitle,
        recommendReason,
        guestName.trim() || undefined,
        movieMeta,
      );
      showToast({
        message: `"${movieTitle}" recommended as ${suggestion.suggestedBy}.`,
        type: "success",
      });
      setShowRecommend(false);
      setRecommendReason("");
      clearQuery();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not send that recommendation.";
      setActionError(message);
    } finally {
      setIsBusy(false);
    }
  }, [
    addSuggestion,
    clearQuery,
    guestName,
    isBusy,
    recommendReason,
    selection,
    showToast,
    trimmed,
  ]);

  const markDropdownInteractionPending = useCallback(() => {
    dropdownInteractionPendingRef.current = true;
    window.setTimeout(() => {
      dropdownInteractionPendingRef.current = false;
    }, 300);
  }, []);

  return {
    movies,
    currentUser,
    isGuest,
    query,
    setQuery,
    trimmed,
    normalized,
    hasQuery,
    isFocused,
    setIsFocused,
    isAddExpanded,
    setIsAddExpanded,
    addExpanded,
    isOpen,
    setIsOpen,
    setIsMounted,
    showPanel,
    isLoading,
    isBusy,
    fetchError,
    actionError,
    setActionError,
    selection,
    setSelection,
    rows,
    groupedRows,
    activeIndex,
    setActiveIndex,
    moveActiveIndex,
    getEnterSelectionIndex,
    catalogRatings,
    submitKind,
    primaryLabel,
    showRecommend,
    setShowRecommend,
    guestName,
    setGuestName,
    recommendReason,
    setRecommendReason,
    listId,
    addInputId,
    inputRef,
    addTriggerRef,
    dropdownInteractionPendingRef,
    onFocusCapture,
    onBlurCapture,
    clearFocusBoundaryCheck,
    hideAutocomplete,
    focusAddInput,
    collapseAddNotch,
    seedFromSearch,
    clearQuery,
    selectRow,
    handlePrimary,
    handleRecommend,
    markDropdownInteractionPending,
  };
}

export type AddNotchController = ReturnType<typeof useAddNotch>;
