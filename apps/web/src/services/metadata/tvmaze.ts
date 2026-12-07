import {
  AUTOCOMPLETE_CACHE_TTL_MS,
  AUTOCOMPLETE_REQUEST_TIMEOUT_MS,
  MAX_AUTOCOMPLETE_CACHE_SIZE,
  TVMAZE_BASE,
  createMergedTimeoutSignal,
  evictMapOldest,
  normalizePosterUrl,
  resolveOriginBase,
  safeParseJson,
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
  show?: Partial<TvMazeShow>;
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

    const data = (await safeParseJson(response)) as TvMazeSearchEntry[] | null;

    if (!Array.isArray(data)) {
      tvmazeSearchCache.set(normKey, { results: [], timestamp: now });
      return [];
    }

    const results = data
      .filter(
        (entry): entry is TvMazeSearchEntry & { show: TvMazeShow } =>
          Boolean(entry?.show) &&
          typeof entry.show?.name === "string" &&
          entry.show.name.trim().length > 0,
      )
      .map((entry) => ({
        title: entry.show.name.trim(),
        year:
          typeof entry.show.premiered === "string"
            ? entry.show.premiered.split("-")[0]
            : undefined,
        imdbID:
          entry.show.id !== undefined ? `tv-${entry.show.id}` : undefined,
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
