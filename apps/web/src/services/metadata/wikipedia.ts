import { isValidUrl } from "../../utils/core.js";
import {
  MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT,
  stripHtml,
} from "./config.js";
import type {
  MovieAutocompleteResult,
  WikipediaPosterResult,
} from "./types.js";

const wikiPosterCache = new Map<
  string,
  { poster: string | null; plot?: string; timestamp: number }
>();

const WIKI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const fetchWikipediaPosterOrSummary = async (
  title: string,
  year?: string,
  signal?: AbortSignal,
): Promise<WikipediaPosterResult | null> => {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;
  const cacheKey = `${cleanTitle.toLowerCase()}::${year || ""}`;
  const now = Date.now();
  const cached = wikiPosterCache.get(cacheKey);
  if (cached && now - cached.timestamp < WIKI_CACHE_TTL_MS) {
    return cached.poster
      ? { posterUrl: cached.poster, plot: cached.plot }
      : null;
  }

  const queriesToTry: string[] = [
    cleanTitle,
    `${cleanTitle} (film)`,
    year ? `${cleanTitle} (${year} film)` : "",
    `${cleanTitle} (movie)`,
    `${cleanTitle} (TV series)`,
    `${cleanTitle} (miniseries)`,
  ].filter(Boolean);

  const fetchCandidate = async (
    q: string,
  ): Promise<WikipediaPosterResult | null> => {
    try {
      const slug = encodeURIComponent(q.trim().replace(/ /g, "_"));
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`,
        {
          signal,
          headers: { Accept: "application/json" },
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          extract?: string;
          description?: string;
          thumbnail?: { source?: string };
          originalimage?: { source?: string };
        };
        const poster = data.originalimage?.source || data.thumbnail?.source;
        if (poster && isValidUrl(poster)) {
          const plot = stripHtml(data.extract);
          return {
            posterUrl: poster,
            plot,
            title: data.title,
            description: data.description,
          };
        }
      }
    } catch {
      // Ignore candidate error
    }
    return null;
  };

  for (const q of queriesToTry) {
    const match = await fetchCandidate(q);
    if (match) {
      wikiPosterCache.set(cacheKey, {
        poster: match.posterUrl,
        plot: match.plot,
        timestamp: now,
      });
      return match;
    }
  }

  // Fallback to Wikipedia search API
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleanTitle + (year ? ` ${year}` : " film"),
    )}&format=json&origin=*`;
    const sRes = await fetch(searchUrl, {
      signal,
      headers: { Accept: "application/json" },
    });
    if (sRes.ok) {
      const sData = (await sRes.json()) as {
        query?: {
          search?: Array<{ title?: string }>;
        };
      };
      const firstResult = sData.query?.search?.[0]?.title;
      if (firstResult) {
        const match = await fetchCandidate(firstResult);
        if (match) {
          wikiPosterCache.set(cacheKey, {
            poster: match.posterUrl,
            plot: match.plot,
            timestamp: now,
          });
          return match;
        }
      }
    }
  } catch {
    // Search lookup ignored
  }

  wikiPosterCache.set(cacheKey, { poster: null, timestamp: now });
  return null;
};

export const fetchMoviePoster = async (
  title: string,
  year?: string,
  signal?: AbortSignal,
): Promise<string | null> => {
  const result = await fetchWikipediaPosterOrSummary(title, year, signal);
  return result?.posterUrl || null;
};

export const wikipediaSearchPayloadToMovieResults = (data: {
  query?: { search?: Array<{ title?: string }> };
}): MovieAutocompleteResult[] => {
  const seen = new Set<string>();
  return (data.query?.search ?? [])
    .map(({ title = "" }): MovieAutocompleteResult | null => {
      if (
        /\((?:disambiguation|soundtrack|novel|song|album)\)$/i.test(title) ||
        /^(?:list of|awards and nominations|accolades received)/i.test(title)
      ) {
        return null;
      }
      const type = /\((?:TV|television|web) series\)$/i.test(title)
        ? "series"
        : "movie";
      const year = title.match(/\((\d{4})(?:\s+(?:film|TV series))?\)$/i)?.[1];
      const cleanTitle = title
        .replace(
          /\s*\((?:\d{4}\s+)?(?:film|movie|TV series|television series|web series)\)$/i,
          "",
        )
        .trim();
      const key = `${cleanTitle.toLowerCase()}|${type}`;
      if (!cleanTitle || seen.has(key)) return null;
      seen.add(key);
      return { title: cleanTitle, year, type };
    })
    .filter((result): result is MovieAutocompleteResult => result !== null)
    .slice(0, MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT);
};

export const searchWikipediaMovieTitles = async (
  query: string,
  signal?: AbortSignal,
): Promise<MovieAutocompleteResult[]> => {
  type WikipediaSearchPayload = {
    query?: {
      searchinfo?: { suggestion?: string };
      search?: Array<{ title?: string }>;
    };
  };
  const fetchSearch = async (searchQuery: string) => {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("list", "search");
    url.searchParams.set("srsearch", searchQuery);
    url.searchParams.set("srnamespace", "0");
    url.searchParams.set("srlimit", "8");
    url.searchParams.set("format", "json");
    url.searchParams.set("origin", "*");
    const response = await fetch(url, {
      signal,
      headers: { Accept: "application/json" },
    });
    return response.ok
      ? ((await response.json()) as WikipediaSearchPayload)
      : null;
  };

  const initial = await fetchSearch(`${query} film`);
  const suggestedQuery = initial?.query?.searchinfo?.suggestion;
  const resolved = suggestedQuery
    ? await fetchSearch(suggestedQuery)
    : initial;
  return wikipediaSearchPayloadToMovieResults(resolved ?? {});
};
