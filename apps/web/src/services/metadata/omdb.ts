import { z } from "zod";
import { sanitizeInput } from "../../utils/core.js";
import {
  AUTOCOMPLETE_CACHE_TTL_MS,
  AUTOCOMPLETE_REQUEST_TIMEOUT_MS,
  MAX_AUTOCOMPLETE_CACHE_SIZE,
  METADATA_REQUEST_TIMEOUT_MS,
  OMDB_API_KEY,
  OMDB_AUTH_FAILURE_CODE,
  OMDB_BASE,
  OMDB_CONFIG_FAILURE_CODE,
  createMergedTimeoutSignal,
  evictMapOldest,
  normalizePosterUrl,
  resolveOriginBase,
  safeParseJson,
  stripHtml,
} from "./config.js";
import { fetchWikipediaPosterOrSummary } from "./wikipedia.js";
import type {
  MovieAutocompleteResult,
  MovieMetadata,
  SearchCacheEntry,
} from "./types.js";

const omdbTitleField = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .optional()
  .transform((v) => {
    if (typeof v === "string") return v;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    return "";
  });

const OmdbMovieSchema = z.object({
  Title: omdbTitleField,
  Year: z.string().optional(),
  imdbID: z.string().optional(),
  Type: z.enum(["movie", "series"]).catch("movie" as never),
  Poster: z.string().optional(),
});

const OmdbSearchResultSchema = z.object({
  Search: z.array(OmdbMovieSchema).optional(),
});

const OmdbMetadataSchema = z.object({
  Title: omdbTitleField,
  Year: z.string().optional(),
  imdbID: z.string().optional(),
  imdbRating: z.string().optional(),
  Type: z.string().optional(),
  Poster: z.string().optional(),
  Plot: z.string().optional(),
  Director: z.string().optional(),
  Actors: z.string().optional(),
  Genre: z.string().optional(),
  Runtime: z.string().optional(),
  Rated: z.string().optional(),
  Released: z.string().optional(),
});

export const omdbSearchCache = new Map<
  string,
  SearchCacheEntry<MovieAutocompleteResult[]>
>();

export const searchOmdbMovies = async (
  query: string,
  signal?: AbortSignal,
  type?: "movie" | "series",
): Promise<MovieAutocompleteResult[]> => {
  const normKey = `${query.trim().toLowerCase()}|${type || "all"}`;
  const cached = omdbSearchCache.get(normKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < AUTOCOMPLETE_CACHE_TTL_MS) {
    return cached.results;
  }

  const url = new URL(OMDB_BASE, resolveOriginBase());
  url.searchParams.set("s", query);
  if (type) {
    url.searchParams.set("type", type);
  }
  if (OMDB_API_KEY.trim().length > 0) {
    url.searchParams.set("apikey", OMDB_API_KEY);
  }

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

    const json = await safeParseJson(response);

    if (!response.ok) {
      if (
        response.status === 401 ||
        (json &&
          typeof json === "object" &&
          "code" in json &&
          json.code === OMDB_AUTH_FAILURE_CODE)
      ) {
        throw new Error("OMDb key was rejected");
      }
      if (
        response.status === 500 &&
        json &&
        typeof json === "object" &&
        "code" in json &&
        json.code === OMDB_CONFIG_FAILURE_CODE
      ) {
        return [];
      }
      throw new Error(`OMDb search failed with status ${response.status}`);
    }

    const data = OmdbSearchResultSchema.parse(json);

    if (!data.Search) {
      omdbSearchCache.set(normKey, { results: [], timestamp: now });
      return [];
    }

    const withTitles = data.Search.filter(
      (movie) => sanitizeInput(movie.Title).length > 0,
    );

    const results = withTitles.slice(0, 6).map(
      (movie): MovieAutocompleteResult => ({
        title: sanitizeInput(movie.Title),
        year: movie.Year,
        imdbID: movie.imdbID,
        type: movie.Type as "movie" | "series",
        poster: normalizePosterUrl(movie.Poster),
      }),
    );

    omdbSearchCache.set(normKey, { results, timestamp: now });
    evictMapOldest(omdbSearchCache, MAX_AUTOCOMPLETE_CACHE_SIZE);
    return results;
  } catch (error) {
    cleanup();
    if (error instanceof Error) {
      if (
        error.message === "OMDb key was rejected" ||
        error.message.startsWith("OMDb search failed with status")
      ) {
        throw error;
      }
      throw new Error(`OMDb search failed: ${error.message}`, { cause: error });
    }
    throw new Error(`OMDb search failed: ${String(error)}`, { cause: error });
  }
};

export const fetchOmdbMetadata = async (
  title: string,
  type?: "movie" | "series" | "youtube",
  imdbId?: string,
  signal?: AbortSignal,
): Promise<MovieMetadata> => {
  if (type === "youtube") {
    return {
      title,
      type: "youtube",
    };
  }

  const { signal: mergedSignal, cleanup } = createMergedTimeoutSignal(
    METADATA_REQUEST_TIMEOUT_MS,
    signal,
  );

  try {
    const url = new URL(OMDB_BASE, resolveOriginBase());
    if (OMDB_API_KEY.trim().length > 0) {
      url.searchParams.set("apikey", OMDB_API_KEY);
    }
    if (imdbId) {
      url.searchParams.set("i", imdbId);
    } else {
      url.searchParams.set("t", title);
    }
    if (type) {
      url.searchParams.set("type", type);
    }

    const response = await fetch(url.toString(), {
      signal: mergedSignal,
      headers: { Accept: "application/json" },
    });
    cleanup();

    const json = await safeParseJson(response);

    if (!response.ok) {
      if (
        response.status === 401 ||
        (json &&
          typeof json === "object" &&
          "code" in json &&
          json.code === OMDB_AUTH_FAILURE_CODE)
      ) {
        throw new Error("OMDb key was rejected");
      }
      if (
        response.status === 500 &&
        json &&
        typeof json === "object" &&
        "code" in json &&
        json.code === OMDB_CONFIG_FAILURE_CODE
      ) {
        const wiki = await fetchWikipediaPosterOrSummary(
          title,
          undefined,
          signal,
        );
        return {
          title,
          poster: wiki?.posterUrl ?? undefined,
          plot: wiki?.plot ?? undefined,
          type: type || "movie",
        };
      }
      throw new Error(
        `OMDb metadata fetch failed with status ${response.status}`,
      );
    }

    const data = OmdbMetadataSchema.parse(json ?? {});
    const requestedTitle = sanitizeInput(title);
    const resolvedTitle = sanitizeInput(data.Title) || requestedTitle;
    let resolvedPoster = normalizePosterUrl(data.Poster);
    let resolvedPlot = stripHtml(data.Plot);

    // If OMDb returned no poster or "N/A", auto-enrich from Wikipedia
    if (!resolvedPoster) {
      try {
        const wiki = await fetchWikipediaPosterOrSummary(
          resolvedTitle || title,
          data.Year,
          signal,
        );
        if (wiki?.posterUrl) {
          resolvedPoster = wiki.posterUrl;
          if (!resolvedPlot && wiki.plot) {
            resolvedPlot = wiki.plot;
          }
        }
      } catch {
        // Continue with available data
      }
    }

    return {
      title: resolvedTitle,
      year: data.Year,
      imdbID: data.imdbID,
      imdbRating:
        data.imdbRating && data.imdbRating !== "N/A"
          ? data.imdbRating
          : undefined,
      type: (data.Type?.toLowerCase() as "movie" | "series") || "movie",
      poster: resolvedPoster,
      plot: resolvedPlot,
      director: data.Director,
      actors: data.Actors?.split(", ").map((actor: string) =>
        sanitizeInput(actor.trim()),
      ),
      genre: data.Genre?.split(", ").map((genre: string) =>
        sanitizeInput(genre.trim()),
      ),
      runtime: data.Runtime,
      rated: data.Rated,
      released: data.Released,
    };
  } catch (error) {
    cleanup();
    if (error instanceof Error) {
      if (
        error.message === "OMDb key was rejected" ||
        error.message.startsWith("OMDb metadata fetch failed with status")
      ) {
        throw error;
      }
      throw new Error(`OMDb metadata fetch failed: ${error.message}`, {
        cause: error,
      });
    }
    throw new Error(`OMDb metadata fetch failed: ${String(error)}`, {
      cause: error,
    });
  }
};

export { fetchOmdbMetadata as fetchMovieMetadata };

// OMDb Metadata Cache

const MAX_CACHE_SIZE = 200;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface CacheEntry {
  promise: Promise<MovieMetadata>;
  timestamp: number;
}

const metadataCache = new Map<string, CacheEntry>();

const buildCacheKey = (title: string, type?: string, imdbID?: string): string =>
  `${imdbID ?? title.trim().toLowerCase()}::${type ?? "movie"}`;

const evictOldest = () => {
  while (metadataCache.size > MAX_CACHE_SIZE) {
    let oldestKey: string | null = null;
    let oldestTimestamp = Infinity;

    for (const [key, entry] of metadataCache.entries()) {
      if (entry.timestamp < oldestTimestamp) {
        oldestTimestamp = entry.timestamp;
        oldestKey = key;
      }
    }

    if (!oldestKey) break;
    metadataCache.delete(oldestKey);
  }
};

export const fetchOmdbMetadataCached = (
  title: string,
  type?: "movie" | "series" | "youtube",
  imdbID?: string,
  signal?: AbortSignal,
): Promise<MovieMetadata> => {
  const key = buildCacheKey(title, type, imdbID);
  const now = Date.now();
  const cached = metadataCache.get(key);

  if (cached) {
    if (now - cached.timestamp < CACHE_TTL_MS) {
      cached.timestamp = now;
      return cached.promise;
    }
    metadataCache.delete(key);
  }

  const request = fetchOmdbMetadata(title, type, imdbID, signal).catch(
    (error) => {
      metadataCache.delete(key);
      throw error;
    },
  );

  metadataCache.set(key, {
    promise: request,
    timestamp: now,
  });

  evictOldest();

  return request;
};
