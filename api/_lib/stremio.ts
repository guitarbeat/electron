import { STREMIO_ADDON_LOGO_URL } from "../../apps/web/src/branding/assets.js";
import type { Movie, User } from "../../apps/web/src/shared/types.js";
import { normalizeImdbId } from "../../apps/web/src/utils/core.js";
import { KNOWN_USERS } from "./common.js";
import { fetchWithRetry } from "./retryFetch.js";

/**
 * Stremio integration helpers shared by the public catalog add-on
 * (`/stremio/*`) and the signed-in library sync (`POST /api/stremio/sync`).
 *
 * Everything here is pure or takes its network calls through `deps` so it can be
 * unit tested without touching Cinemeta or api.strem.io.
 */

export type StremioType = "movie" | "series";

export const STREMIO_ADDON_ID = "lol.alw.electron.catalog";
export const STREMIO_CATALOG_PAGE_SIZE = 100;
export const CINEMETA_BASE_URL = "https://v3-cinemeta.strem.io";
export const STREMIO_API_BASE_URL = "https://api.strem.io/api";

export const STREMIO_CATALOG_IDS = [
  "electron-watching",
  "electron-queue",
  "electron-all",
] as const;
export type StremioCatalogId = (typeof STREMIO_CATALOG_IDS)[number];

const CATALOG_LABELS: Record<StremioCatalogId, string> = {
  "electron-watching": "Electron · Watching",
  "electron-queue": "Electron · Queue",
  "electron-all": "Electron · Everything",
};

export const isStremioCatalogId = (value: string): value is StremioCatalogId =>
  (STREMIO_CATALOG_IDS as readonly string[]).includes(value);

export const isStremioType = (value: string): value is StremioType =>
  value === "movie" || value === "series";

export interface StremioMeta {
  id: string;
  type: StremioType;
  name: string;
  poster?: string;
  posterShape: "poster";
  releaseInfo?: string;
  description?: string;
  genres?: string[];
  imdbRating?: string;
}

export interface ResolvedTitle {
  movie: Movie;
  id: string;
  type: StremioType;
  name: string;
  poster?: string;
  releaseInfo?: string;
  description?: string;
}

// ─── Manifest ──────────────────────────────────────────────────────────────

export const buildStremioManifest = () => ({
  id: STREMIO_ADDON_ID,
  version: "1.0.0",
  name: "Electron Movie Night",
  description:
    "Aaron & Electra's shared Electron watchlist: what you're watching, the shared queue, and everything on the wall.",
  logo: STREMIO_ADDON_LOGO_URL,
  resources: ["catalog"],
  types: ["movie", "series"],
  idPrefixes: ["tt"],
  catalogs: STREMIO_CATALOG_IDS.flatMap((id) =>
    (["movie", "series"] as const).map((type) => ({
      type,
      id,
      name: CATALOG_LABELS[id],
      extra: [{ name: "skip", isRequired: false }],
    })),
  ),
  behaviorHints: { configurable: false, configurationRequired: false },
});

// ─── Catalog selection ─────────────────────────────────────────────────────

const watchedByAll = (movie: Movie): boolean =>
  KNOWN_USERS.every((user: User) => movie.watchedBy.includes(user));

/** Titles both Aaron and Electra have marked Seen ("Shared Seen"). */
export const isSharedSeen = (movie: Movie): boolean => watchedByAll(movie);

export const selectCatalogMovies = (
  movies: readonly Movie[],
  catalogId: StremioCatalogId,
): Movie[] => {
  const eligible = movies.filter((movie) => movie.mediaType !== "youtube");
  const filtered =
    catalogId === "electron-watching"
      ? eligible.filter((movie) => (movie.watchingBy?.length ?? 0) > 0)
      : catalogId === "electron-queue"
        ? eligible.filter(
            (movie) =>
              !watchedByAll(movie) && (movie.watchingBy?.length ?? 0) === 0,
          )
        : eligible;

  return [...filtered].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
};

/** Parses Stremio's `skip=100&genre=…` extra segment. */
export const parseStremioExtra = (extra: string | undefined): { skip: number } => {
  if (!extra) return { skip: 0 };
  const params = new URLSearchParams(extra);
  const skip = Number.parseInt(params.get("skip") ?? "0", 10);
  return { skip: Number.isFinite(skip) && skip > 0 ? skip : 0 };
};

// ─── IMDb id + media type resolution ───────────────────────────────────────

const SERIES_HINTS = new Set([
  "series",
  "tv",
  "show",
  "tvshow",
  "tv show",
  "tv series",
  "tv-series",
  "tvseries",
  "miniseries",
  "episode",
]);

export const guessStremioType = (movie: Movie): StremioType =>
  [movie.mediaType, movie.category].some(
    (value) => value && SERIES_HINTS.has(value.trim().toLowerCase()),
  )
    ? "series"
    : "movie";

interface CinemetaMeta {
  id?: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  poster?: string;
  releaseInfo?: string;
  year?: string | number;
  description?: string;
}

export interface CinemetaLookup {
  id: string;
  type: StremioType;
  name?: string;
  poster?: string;
  releaseInfo?: string;
  description?: string;
}

export type JsonFetcher = (url: string) => Promise<unknown | null>;

export const defaultJsonFetcher: JsonFetcher = async (url) => {
  try {
    const response = await fetchWithRetry(
      url,
      { headers: { Accept: "application/json" } },
      "cinemeta",
      { timeoutMs: 4000 },
    );
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
};

const RESOLVER_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RESOLVER_ENTRIES = 2000;

/** Small TTL cache so repeated catalog/sync calls don't re-hit Cinemeta. */
export class ResolverCache {
  private readonly entries = new Map<string, { value: CinemetaLookup | null; expires: number }>();

  get(key: string, now = Date.now()): CinemetaLookup | null | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.expires <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: CinemetaLookup | null, now = Date.now()): void {
    if (this.entries.size >= MAX_RESOLVER_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expires: now + RESOLVER_TTL_MS });
  }

  clear(): void {
    this.entries.clear();
  }
}

export const resolverCache = new ResolverCache();

const toLookup = (meta: CinemetaMeta | undefined, type: StremioType): CinemetaLookup | null => {
  const id = normalizeImdbId(meta?.imdb_id ?? meta?.id);
  if (!meta || !id) return null;
  return {
    id,
    type,
    name: meta.name,
    poster: meta.poster,
    releaseInfo:
      meta.releaseInfo ?? (meta.year !== undefined ? String(meta.year) : undefined),
    description: meta.description,
  };
};

/**
 * Cinemeta's series endpoint is the reliable type check: it answers `{}` for movie ids,
 * while its movie endpoint happily returns an unrelated TMDB match for series ids.
 * Returns the series lookup, `false` when Cinemeta says "not a series", or `null` when
 * Cinemeta could not be reached.
 */
const fetchCinemetaSeries = async (
  id: string,
  fetchJson: JsonFetcher,
): Promise<CinemetaLookup | false | null> => {
  const body = (await fetchJson(
    CINEMETA_BASE_URL + "/meta/series/" + id + ".json",
  )) as { meta?: CinemetaMeta | null } | null;
  if (!body) return null;
  const meta = body.meta ?? undefined;
  if (!meta?.name || normalizeImdbId(meta.imdb_id ?? meta.id) !== id) return false;
  return toLookup(meta, "series");
};

export const metahubPoster = (id: string): string =>
  "https://images.metahub.space/poster/medium/" + id + "/img";

const normalizeName = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const yearOf = (value: string | undefined): string | undefined =>
  value?.match(/\d{4}/)?.[0];

const searchCinemeta = async (
  movie: Movie,
  preferred: StremioType,
  fetchJson: JsonFetcher,
): Promise<CinemetaLookup | null> => {
  const query = encodeURIComponent(movie.title.trim());
  const order: StremioType[] = preferred === "series" ? ["series", "movie"] : ["movie", "series"];
  const wantedName = normalizeName(movie.title);
  const wantedYear = yearOf(movie.year);
  const candidates: Array<{ lookup: CinemetaLookup; score: number }> = [];

  for (const [index, type] of order.entries()) {
    const body = (await fetchJson(
      CINEMETA_BASE_URL + "/catalog/" + type + "/top/search=" + query + ".json",
    )) as { metas?: CinemetaMeta[] } | null;
    for (const meta of body?.metas?.slice(0, 5) ?? []) {
      const lookup = toLookup(meta, type);
      if (!lookup) continue;
      const nameMatches = normalizeName(lookup.name ?? "") === wantedName;
      const yearMatches = wantedYear !== undefined && yearOf(lookup.releaseInfo) === wantedYear;
      if (!nameMatches && !yearMatches) continue;
      const score = (nameMatches ? 4 : 0) + (yearMatches ? 2 : 0) + (index === 0 ? 1 : 0);
      candidates.push({ lookup, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  // Require an exact name match, or a year match when the name is close enough to search.
  return best && best.score >= 4 ? best.lookup : null;
};

export interface ResolveOptions {
  fetchJson?: JsonFetcher;
  cache?: ResolverCache;
}

/**
 * Resolves an Electron title to a Stremio IMDb id and media type.
 *
 * - Prefers the stored `imdbID`, confirming its type with Cinemeta and correcting
 *   TV shows that were saved as movies (and vice versa).
 * - Falls back to a Cinemeta title search when no IMDb id is stored.
 * - Returns `null` for YouTube entries and anything that can't map to a `tt…` id.
 */
export const resolveStremioTitle = async (
  movie: Movie,
  { fetchJson = defaultJsonFetcher, cache = resolverCache }: ResolveOptions = {},
): Promise<ResolvedTitle | null> => {
  if (movie.mediaType === "youtube") return null;

  const storedId = normalizeImdbId(movie.imdbID);
  const guessed = guessStremioType(movie);
  const cacheKey = storedId ? "id:" + storedId : "q:" + normalizeName(movie.title) + ":" + (yearOf(movie.year) ?? "");

  let lookup = cache.get(cacheKey);
  if (lookup === undefined) {
    if (storedId) {
      const series = await fetchCinemetaSeries(storedId, fetchJson);
      lookup =
        series === null
          ? // Cinemeta being unreachable must not drop titles with a known id.
            { id: storedId, type: guessed }
          : series || { id: storedId, type: "movie" };
    } else {
      lookup = await searchCinemeta(movie, guessed, fetchJson);
    }
    cache.set(cacheKey, lookup);
  }

  if (!lookup) return null;

  return {
    movie,
    id: lookup.id,
    type: lookup.type,
    name: movie.title || lookup.name || lookup.id,
    poster: movie.customPosterUrl || movie.posterUrl || lookup.poster || metahubPoster(lookup.id),
    releaseInfo: movie.year || lookup.releaseInfo,
    description: movie.plot || lookup.description,
  };
};

export const resolveStremioTitles = async (
  movies: readonly Movie[],
  options: ResolveOptions & { concurrency?: number } = {},
): Promise<{ resolved: ResolvedTitle[]; unresolved: Movie[] }> => {
  const results: Array<ResolvedTitle | null> = new Array(movies.length).fill(null);
  const concurrency = Math.max(1, options.concurrency ?? 6);
  let cursor = 0;

  const worker = async () => {
    while (cursor < movies.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await resolveStremioTitle(movies[index], options);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, movies.length) }, worker));

  const resolved: ResolvedTitle[] = [];
  const unresolved: Movie[] = [];
  results.forEach((result, index) => {
    if (result) resolved.push(result);
    else if (movies[index].mediaType !== "youtube") unresolved.push(movies[index]);
  });
  return { resolved, unresolved };
};

export const toStremioMeta = (title: ResolvedTitle): StremioMeta => {
  const meta: StremioMeta = {
    id: title.id,
    type: title.type,
    name: title.name,
    posterShape: "poster",
  };
  if (title.poster) meta.poster = title.poster;
  if (title.releaseInfo) meta.releaseInfo = title.releaseInfo;
  if (title.description) meta.description = title.description;
  const genres = title.movie.genre
    ?.split(",")
    .map((genre) => genre.trim())
    .filter(Boolean);
  if (genres && genres.length > 0) meta.genres = genres;
  if (title.movie.imdbRating) meta.imdbRating = title.movie.imdbRating;
  return meta;
};

/**
 * Builds one catalog page: filter, resolve (cached per IMDb id), keep titles whose
 * resolved type matches the requested catalog type, then paginate.
 */
export const buildCatalogMetas = async (
  movies: readonly Movie[],
  type: StremioType,
  catalogId: StremioCatalogId,
  skip: number,
  options: ResolveOptions = {},
): Promise<StremioMeta[]> => {
  const selected = selectCatalogMovies(movies, catalogId);
  const { resolved } = await resolveStremioTitles(selected, options);
  const seen = new Set<string>();
  return resolved
    .filter((title) => {
      if (title.type !== type || seen.has(title.id)) return false;
      seen.add(title.id);
      return true;
    })
    .slice(skip, skip + STREMIO_CATALOG_PAGE_SIZE)
    .map(toStremioMeta);
};

// ─── Library merge ─────────────────────────────────────────────────────────

export interface StremioLibraryState {
  lastWatched?: string | null;
  timeWatched?: number;
  timeOffset?: number;
  overallTimeWatched?: number;
  timesWatched?: number;
  flaggedWatched?: number;
  duration?: number;
  video_id?: string | null;
  watched?: string | null;
  noNotif?: boolean;
  [key: string]: unknown;
}

export interface StremioLibraryItem {
  _id: string;
  name: string;
  type: string;
  poster?: string | null;
  posterShape?: string;
  removed: boolean;
  temp: boolean;
  _ctime?: string;
  _mtime: string;
  state: StremioLibraryState;
  behaviorHints?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LibraryMergeTitle {
  id: string;
  type: StremioType;
  name: string;
  poster?: string;
  sharedSeen: boolean;
}

export interface LibraryMergePlan {
  changes: StremioLibraryItem[];
  added: number;
  updated: number;
  unchanged: number;
  /** Shared Seen titles newly flagged watched by this sync. */
  watched: number;
  /** Shared Seen titles that are flagged watched in Stremio after this sync. */
  sharedSeen: number;
}

const emptyState = (): StremioLibraryState => ({
  lastWatched: null,
  timeWatched: 0,
  timeOffset: 0,
  overallTimeWatched: 0,
  timesWatched: 0,
  flaggedWatched: 0,
  duration: 0,
  video_id: null,
  watched: null,
  noNotif: false,
});

/** Collapses duplicate Electron rows that resolve to the same IMDb id. */
export const toMergeTitles = (titles: readonly ResolvedTitle[]): LibraryMergeTitle[] => {
  const byId = new Map<string, LibraryMergeTitle>();
  for (const title of titles) {
    const existing = byId.get(title.id);
    const sharedSeen = isSharedSeen(title.movie);
    if (existing) {
      existing.sharedSeen = existing.sharedSeen || sharedSeen;
      existing.poster = existing.poster ?? title.poster;
      continue;
    }
    byId.set(title.id, {
      id: title.id,
      type: title.type,
      name: title.name,
      poster: title.poster,
      sharedSeen,
    });
  }
  return [...byId.values()];
};

/**
 * Non-destructive merge of Electron titles into a Stremio library.
 *
 * - Adds missing titles and restores removed/temp ones to the library.
 * - Flags Shared Seen titles as watched without touching resume progress
 *   (`video_id`, `timeOffset`, the `watched` bitfield, play counts).
 * - Never un-watches a title and never rewrites items that already match.
 */
export const planLibraryMerge = (
  existingItems: readonly StremioLibraryItem[],
  titles: readonly LibraryMergeTitle[],
  now: Date = new Date(),
): LibraryMergePlan => {
  const nowIso = now.toISOString();
  const existingById = new Map(existingItems.map((item) => [item._id, item]));
  const plan: LibraryMergePlan = {
    changes: [],
    added: 0,
    updated: 0,
    unchanged: 0,
    watched: 0,
    sharedSeen: 0,
  };

  for (const title of titles) {
    const existing = existingById.get(title.id);

    if (!existing) {
      const state = emptyState();
      if (title.sharedSeen) {
        state.flaggedWatched = 1;
        state.timesWatched = 1;
        plan.watched += 1;
        plan.sharedSeen += 1;
      }
      plan.changes.push({
        _id: title.id,
        name: title.name,
        type: title.type,
        poster: title.poster ?? null,
        posterShape: "poster",
        removed: false,
        temp: false,
        _ctime: nowIso,
        _mtime: nowIso,
        state,
        behaviorHints: {
          defaultVideoId: title.type === "movie" ? title.id : null,
          featuredVideoId: null,
          hasScheduledVideos: false,
        },
      });
      plan.added += 1;
      continue;
    }

    const next: StremioLibraryItem = { ...existing, state: { ...existing.state } };
    let changed = false;

    if (next.removed !== false) {
      next.removed = false;
      changed = true;
    }
    if (next.temp !== false) {
      next.temp = false;
      changed = true;
    }
    if (!next.poster && title.poster) {
      next.poster = title.poster;
      changed = true;
    }
    if (title.sharedSeen) {
      if (next.state.flaggedWatched !== 1) {
        next.state.flaggedWatched = 1;
        next.state.timesWatched = Math.max(Number(next.state.timesWatched) || 0, 1);
        plan.watched += 1;
        changed = true;
      }
      plan.sharedSeen += 1;
    }

    if (changed) {
      next._mtime = nowIso;
      plan.changes.push(next);
      plan.updated += 1;
    } else {
      plan.unchanged += 1;
    }
  }

  return plan;
};

// ─── api.strem.io client ───────────────────────────────────────────────────

export class StremioApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "StremioApiError";
  }
}

interface StremioEnvelope {
  result?: unknown;
  error?: { message?: string } | string;
}

export type StremioPoster = (method: string, body: Record<string, unknown>) => Promise<unknown>;

export const defaultStremioPoster: StremioPoster = async (method, body) => {
  const response = await fetchWithRetry(
    STREMIO_API_BASE_URL + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    },
    "stremio-" + method,
    { timeoutMs: 10_000 },
  );
  const parsed = (await response.json().catch(() => null)) as StremioEnvelope | null;
  if (!response.ok || !parsed || parsed.error) {
    // Upstream messages can echo request details; keep only a generic description.
    throw new StremioApiError("Stremio " + method + " failed (HTTP " + response.status + ").", response.status);
  }
  return parsed.result;
};

export interface StremioCredentials {
  authKey?: string;
  email?: string;
  password?: string;
}

export const readStremioCredentials = (
  env: Record<string, string | undefined> = process.env,
): StremioCredentials | null => {
  const authKey = env.STREMIO_AUTH_KEY?.trim();
  if (authKey) return { authKey };
  const email = env.STREMIO_EMAIL?.trim();
  const password = env.STREMIO_PASSWORD;
  if (email && password) return { email, password };
  return null;
};

export const getStremioAuthKey = async (
  credentials: StremioCredentials,
  post: StremioPoster = defaultStremioPoster,
): Promise<string> => {
  if (credentials.authKey) return credentials.authKey;
  const result = (await post("login", {
    type: "Login",
    email: credentials.email,
    password: credentials.password,
    facebook: false,
  })) as { authKey?: string } | null;
  if (!result?.authKey) {
    throw new StremioApiError("Stremio login did not return a session.", 502);
  }
  return result.authKey;
};

export const fetchStremioLibrary = async (
  authKey: string,
  post: StremioPoster = defaultStremioPoster,
): Promise<StremioLibraryItem[]> => {
  const result = await post("datastoreGet", {
    authKey,
    collection: "libraryItem",
    ids: [],
    all: true,
  });
  return Array.isArray(result) ? (result as StremioLibraryItem[]) : [];
};

export const putStremioLibraryItems = async (
  authKey: string,
  changes: StremioLibraryItem[],
  post: StremioPoster = defaultStremioPoster,
): Promise<void> => {
  if (changes.length === 0) return;
  await post("datastorePut", { authKey, collection: "libraryItem", changes });
};
