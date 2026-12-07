import { sanitizeInput } from "../../utils/core.js";
import {
  AUTOCOMPLETE_CACHE_TTL_MS,
  MAX_AUTOCOMPLETE_CACHE_SIZE,
  MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT,
  MOVIE_AUTOCOMPLETE_RESULT_LIMIT,
  evictMapOldest,
} from "./config.js";
import { omdbSearchCache, searchOmdbMovies } from "./omdb.js";
import { searchTvMazeShows, tvmazeSearchCache } from "./tvmaze.js";
import { searchWikipediaMovieTitles } from "./wikipedia.js";
import type { MovieAutocompleteResult, SearchCacheEntry } from "./types.js";

const autocompleteMergedCache = new Map<
  string,
  SearchCacheEntry<MovieAutocompleteResult[]>
>();

const getMovieAutocompleteResultKey = (
  result: MovieAutocompleteResult,
): string =>
  `${sanitizeInput(result.title).toLowerCase()}|${sanitizeInput(result.year || "").toLowerCase()}|${result.type}`;

export const mergeMovieAutocompleteResults = (
  movieResults: MovieAutocompleteResult[],
  seriesResults: MovieAutocompleteResult[],
  query?: string,
): MovieAutocompleteResult[] => {
  const normalizedQuery = (query || "").trim().toLowerCase();

  const getScore = (item: MovieAutocompleteResult): number => {
    if (!normalizedQuery) return 0;
    const norm = item.title.toLowerCase();
    if (norm === normalizedQuery) return 2;
    if (norm.startsWith(normalizedQuery)) return 1;
    return 0;
  };

  const uniqueScoredResults: {
    item: MovieAutocompleteResult;
    score: number;
  }[] = [];
  const seen = new Set<string>();

  const maxLen = Math.max(movieResults.length, seriesResults.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < movieResults.length) {
      const item = movieResults[i];
      const key = getMovieAutocompleteResultKey(item);
      if (!seen.has(key)) {
        seen.add(key);
        uniqueScoredResults.push({ item, score: getScore(item) });
      }
    }
    if (i < seriesResults.length) {
      const item = seriesResults[i];
      const key = getMovieAutocompleteResultKey(item);
      if (!seen.has(key)) {
        seen.add(key);
        uniqueScoredResults.push({ item, score: getScore(item) });
      }
    }
  }

  return uniqueScoredResults
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return 0;
    })
    .map((entry) => entry.item)
    .slice(0, MOVIE_AUTOCOMPLETE_RESULT_LIMIT);
};

/**
 * Synchronous cache lookup for instantaneous autocomplete rendering (0ms delay).
 */
export const getCachedMovieAutocomplete = (
  query: string,
): MovieAutocompleteResult[] | null => {
  const normKey = query.trim().toLowerCase();
  if (normKey.length < 2) return null;

  const now = Date.now();
  const cached = autocompleteMergedCache.get(normKey);
  if (cached && now - cached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS) {
    return cached.results;
  }

  const omdbCached = omdbSearchCache.get(`${normKey}|all`);
  const tvmazeCached = tvmazeSearchCache.get(normKey);
  if (omdbCached || tvmazeCached) {
    const omdbList =
      omdbCached && now - omdbCached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS
        ? omdbCached.results
        : [];
    const tvList =
      tvmazeCached && now - tvmazeCached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS
        ? tvmazeCached.results
        : [];
    if (omdbList.length > 0 || tvList.length > 0) {
      const merged = mergeMovieAutocompleteResults(
        omdbList.slice(0, MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT),
        tvList.slice(0, MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT),
        query,
      );
      autocompleteMergedCache.set(normKey, { results: merged, timestamp: now });
      return merged;
    }
  }

  return null;
};

export const searchMovieAutocomplete = async (
  query: string,
  options: { signal?: AbortSignal } = {},
): Promise<MovieAutocompleteResult[]> => {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return [];
  }

  const normKey = trimmedQuery.toLowerCase();
  const now = Date.now();
  const cached = autocompleteMergedCache.get(normKey);
  if (cached && now - cached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS) {
    return cached.results;
  }

  const [omdbResults, tvMazeResults] = await Promise.allSettled([
    searchOmdbMovies(trimmedQuery, options.signal),
    searchTvMazeShows(trimmedQuery, options.signal),
  ]);

  const successfulOmdbResults =
    omdbResults.status === "fulfilled" ? omdbResults.value : [];
  const successfulTvMazeResults =
    tvMazeResults.status === "fulfilled" ? tvMazeResults.value : [];

  const omdbLimited = successfulOmdbResults.slice(
    0,
    MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT,
  );
  const tvMazeLimited = successfulTvMazeResults.slice(
    0,
    MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT,
  );

  let merged = mergeMovieAutocompleteResults(
    omdbLimited,
    tvMazeLimited,
    query,
  );

  if (merged.length === 0 && !options.signal?.aborted) {
    try {
      const wikipediaResults = await searchWikipediaMovieTitles(
        trimmedQuery,
        options.signal,
      );
      merged = mergeMovieAutocompleteResults(wikipediaResults, [], query);
    } catch {
      // The primary providers still determine availability; tolerant fallback is best effort.
    }
  }

  if (
    merged.length === 0 &&
    omdbResults.status === "rejected" &&
    tvMazeResults.status === "rejected"
  ) {
    throw omdbResults.reason;
  }

  autocompleteMergedCache.set(normKey, { results: merged, timestamp: now });
  evictMapOldest(autocompleteMergedCache, MAX_AUTOCOMPLETE_CACHE_SIZE);

  return merged;
};
