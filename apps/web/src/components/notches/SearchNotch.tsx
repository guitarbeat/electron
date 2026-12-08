import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { useExclusiveNotch } from "@/app/dynamicNotch";
import { useNotchContext, useNotchSlot } from "@/app/notchContextValue";
import { readStoredString, writeStoredString } from "@/utils/core";
import { NotchShell } from "./NotchShell";
import { NotchInputShell } from "./NotchInputShell";

const RECENT_SEARCHES_KEY = "electron_recent_library_searches_v1";
const MAX_RECENT_SEARCHES = 4;

function loadRecentSearches(): string[] {
  const raw = readStoredString(RECENT_SEARCHES_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string, current: string[]): string[] {
  const clean = term.trim();
  if (clean.length < 2) return current;
  const next = [
    clean,
    ...current.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, MAX_RECENT_SEARCHES);
  writeStoredString(RECENT_SEARCHES_KEY, JSON.stringify(next));
  return next;
}

export interface SearchNotchProps {
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  searchResultCount?: number;
  libraryCount?: number;
  movies: ReadonlyArray<{ genre?: string }>;
  isExpanded: boolean;
  isAddExpanded: boolean;
  isPinnedCollapsed: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onPinnedCollapsedChange: (collapsed: boolean) => void;
  onFocusSearch: () => void;
  onSwitchToAdd: (seedTitle: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

export const SearchNotch: React.FC<SearchNotchProps> = ({
  searchQuery,
  onSearchQueryChange,
  searchResultCount,
  libraryCount,
  movies,
  isExpanded,
  isAddExpanded,
  isPinnedCollapsed,
  onExpandedChange,
  onPinnedCollapsedChange,
  onFocusSearch,
  onSwitchToAdd,
  inputRef,
}) => {
  const {
    motion: { shouldReduceMotion },
  } = useNotchContext();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);

  const searchExpanded =
    isExpanded || (Boolean(searchQuery) && !isAddExpanded && !isPinnedCollapsed);

  const collapseSearchNotch = useCallback(() => {
    onExpandedChange(false);
    if (searchQuery) onPinnedCollapsedChange(true);
  }, [onExpandedChange, onPinnedCollapsedChange, searchQuery]);

  useExclusiveNotch("search", isExpanded, collapseSearchNotch);
  useNotchSlot("search", {
    isOpen: searchExpanded,
    onOpen: onFocusSearch,
    onClose: collapseSearchNotch,
  });

  const quickPickChips = useMemo(() => {
    const chips: Array<{ label: string; kind: "recent" | "genre" }> = [];
    const seen = new Set<string>();

    for (const term of recentSearches) {
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      chips.push({ label: term, kind: "recent" });
    }

    const genreCounts = new Map<string, number>();
    for (const movie of movies) {
      if (!movie.genre) continue;
      for (const rawGenre of movie.genre.split(",")) {
        const genre = rawGenre.trim();
        if (!genre || genre.toLowerCase() === "n/a") continue;
        genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
      }
    }

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([genre]) => genre);

    for (const genre of topGenres) {
      if (chips.length >= 6) break;
      const key = genre.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      chips.push({ label: genre, kind: "genre" });
    }

    return chips;
  }, [movies, recentSearches]);

  const applyQuickPick = useCallback(
    (term: string, kind: "recent" | "genre") => {
      const alreadySelected =
        searchQuery.trim().toLowerCase() === term.toLowerCase();
      onPinnedCollapsedChange(false);
      if (alreadySelected) {
        onSearchQueryChange("");
      } else {
        onSearchQueryChange(term);
        if (kind === "recent") {
          setRecentSearches((prev) => saveRecentSearch(term, prev));
        }
      }
    },
    [onPinnedCollapsedChange, onSearchQueryChange, searchQuery],
  );

  const clearAndRefocus = useCallback(() => {
    onSearchQueryChange("");
    onPinnedCollapsedChange(false);
    inputRef.current?.focus();
  }, [inputRef, onPinnedCollapsedChange, onSearchQueryChange]);

  const hasBadge = Boolean(searchQuery && !searchExpanded);

  return (
    <NotchShell
      name="search"
      isOpen={searchExpanded}
      hasBadge={hasBadge}
      onOpen={onFocusSearch}
      onClose={collapseSearchNotch}
      className={`y2k-library-search y2k-symbol-control${searchExpanded ? " is-expanded" : ""}${hasBadge ? " has-active-query" : ""}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !searchQuery) {
          onExpandedChange(false);
        }
      }}
    >
      <NotchInputShell
        notch="search"
        isExpanded={searchExpanded}
        icon="search"
        triggerLabel="Search"
        triggerRef={triggerRef}
        triggerAriaLabel="Search movies (/)"
        triggerTitle="Search watchlist (/)"
        triggerTooltip="Search (/)"
        controlsId={inputId}
        onTriggerClick={onFocusSearch}
        statusBadge={
          hasBadge ? (
            <motion.span
              className="dyn-notch-status-badge"
              aria-live="polite"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: -8, scale: 0.92 }
              }
              animate={{ opacity: 1, x: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <button
                type="button"
                className="dyn-notch-status-badge__text"
                onClick={onFocusSearch}
                title={`Filtering by "${searchQuery}" — click to edit`}
              >
                &ldquo;{searchQuery}&rdquo;
                {searchResultCount !== undefined ? ` · ${searchResultCount}` : ""}
              </button>
              <button
                type="button"
                className="dyn-notch-status-badge__clear"
                aria-label="Clear active search filter"
                title="Clear search filter"
                onClick={(event) => {
                  event.stopPropagation();
                  onSearchQueryChange("");
                  onPinnedCollapsedChange(false);
                }}
              >
                <X size={11} />
              </button>
            </motion.span>
          ) : null
        }
        fieldChildren={
          <>
            <input
              id={inputId}
              ref={inputRef}
              type="search"
              className="y2k-search-capsule__input"
              value={searchQuery}
              onChange={(event) => {
                onPinnedCollapsedChange(false);
                onSearchQueryChange(event.target.value);
              }}
              placeholder="Search movies..."
              aria-label="Search your watchlist"
              autoComplete="off"
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter" && searchQuery.trim().length >= 2) {
                  setRecentSearches((prev) => saveRecentSearch(searchQuery, prev));
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  onSearchQueryChange("");
                  onPinnedCollapsedChange(false);
                  onExpandedChange(false);
                  triggerRef.current?.focus();
                }
              }}
            />
            {searchQuery ? (
              <button
                type="button"
                className="y2k-search-capsule__clear"
                aria-label="Clear watchlist search"
                onClick={clearAndRefocus}
              >
                <X size={14} />
              </button>
            ) : (
              <kbd className="y2k-search-capsule__kbd" aria-hidden="true">
                /
              </kbd>
            )}
          </>
        }
        hint={
          searchExpanded
            ? {
                closeLabel: "Close watchlist search",
                onClose: () => {
                  collapseSearchNotch();
                  triggerRef.current?.focus();
                },
                status:
                  searchQuery && searchResultCount !== undefined ? (
                    searchResultCount === 0 ? (
                      <span>
                        No matches for <strong>&ldquo;{searchQuery.trim()}&rdquo;</strong>
                      </span>
                    ) : (
                      <span>
                        <strong>{searchResultCount}</strong> of{" "}
                        {libraryCount ?? searchResultCount}{" "}
                        {(libraryCount ?? searchResultCount) === 1
                          ? "title"
                          : "titles"}{" "}
                        match
                      </span>
                    )
                  ) : (
                    <span>Filters the wall as you type</span>
                  ),
                actions: (
                  <>
                    {searchQuery.trim().length >= 2 && searchResultCount === 0 ? (
                      <button
                        type="button"
                        className="dyn-notch-hint__action dyn-notch-hint__action--add"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onSwitchToAdd(searchQuery)}
                      >
                        + Add &ldquo;{searchQuery.trim()}&rdquo;
                      </button>
                    ) : null}
                    {searchQuery ? (
                      <button
                        type="button"
                        className="dyn-notch-hint__action"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={clearAndRefocus}
                      >
                        Clear
                      </button>
                    ) : null}
                  </>
                ),
              }
            : null
        }
        footer={
          searchExpanded && quickPickChips.length > 0 ? (
            <motion.div
              className="dyn-notch-quick-picks"
              role="group"
              aria-label="Quick search suggestions"
              initial={
                shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }
              }
              animate={{ opacity: 1, y: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0.14 }
                  : { type: "spring", stiffness: 420, damping: 32, mass: 0.65 }
              }
            >
              {quickPickChips.map((chip) => {
                const isActiveChip =
                  searchQuery.trim().toLowerCase() === chip.label.toLowerCase();
                return (
                  <button
                    key={chip.label.toLowerCase()}
                    type="button"
                    className={`dyn-notch-quick-picks__chip${isActiveChip ? " is-active" : ""}${chip.kind === "recent" ? " is-recent" : ""}`}
                    aria-pressed={isActiveChip}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyQuickPick(chip.label, chip.kind)}
                  >
                    {chip.kind === "recent" ? (
                      <span
                        className="dyn-notch-quick-picks__tag"
                        aria-hidden="true"
                      >
                        Recent
                      </span>
                    ) : null}
                    <span>{chip.label}</span>
                  </button>
                );
              })}
            </motion.div>
          ) : null
        }
      />
    </NotchShell>
  );
};
