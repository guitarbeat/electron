import {
  AUTOCOMPLETE_CACHE_TTL_MS,
  AUTOCOMPLETE_REQUEST_TIMEOUT_MS,
  MAX_AUTOCOMPLETE_CACHE_SIZE,
  TVMAZE_BASE,
  createMergedTimeoutSignal,
  evictMapOldest,
  normalizePosterUrl,
  resolveOriginBase,
} from "./config.js";
import type { MovieAutocompleteResult, SearchCacheEntry } from "./types.js";

interface TvMazeShow {
  id: number;
  name: string;
  premiered?: string;
  image?: { medium?: string; original?: string };
}

interface TvMazeSearchEntry {
  score: number;
  show: TvMazeShow;
}

export const tvmazeSearchCache = new Map<
  string,
  SearchCacheEntry<MovieAutocompleteResult[]>
>();

export const searchTvMazeShows = async (
  query: string,
  signal?: AbortSignal,
): Promise<MovieAutocompleteResult[]> => {
  const normKey = query.trim().toLowerCase();
  const cached = tvmazeSearchCache.get(normKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS) {
    return cached.results;
  }

  const url = new URL(TVMAZE_BASE, resolveOriginBase());
  url.searchParams.set("mode", "search");
  url.searchParams.set("q", query);

  const { signal: mergedSignal, cleanup } = createMergedTimeoutSignal(
    AUTOCOMPLETE_REQUEST_TIMEOUT_MS,
    signal,
  );

  try {
    const response = await fetch(url.toString(), {
      signal: mergedSignal,
      headers: { Accept: "application/json" },
    });
    cleanup();

    if (!response.ok) {
      throw new Error(`TVMaze search failed with status ${response.status}`);
    }

    const data = (await response.json()) as TvMazeSearchEntry[];

    if (!Array.isArray(data)) {
      tvmazeSearchCache.set(normKey, { results: [], timestamp: now });
      return [];
    }

    const results = data.map((entry) => ({
      title: entry.show.name || "",
      year: entry.show.premiered?.split("-")[0],
      imdbID: `tv-${entry.show.id}`,
      type: "series" as const,
      poster: normalizePosterUrl(
        entry.show.image?.medium || entry.show.image?.original,
      ),
    }));

    tvmazeSearchCache.set(normKey, { results, timestamp: now });
    evictMapOldest(tvmazeSearchCache, MAX_AUTOCOMPLETE_CACHE_SIZE);
    return results;
  } catch (error) {
    cleanup();
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw new Error(
      `TVMaze search failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      { cause: error },
    );
  }
};
