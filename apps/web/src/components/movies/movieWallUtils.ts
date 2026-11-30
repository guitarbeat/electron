import type { Movie, User } from "../../shared/types.ts";

export type MovieFormatFilter = "all" | "movie" | "series" | "youtube";
export type MovieProgressFilter = "all" | "unwatched" | "watching" | "watched";
export type MovieAddedByFilter = "all" | User;
export type MovieStatusPreset = "all" | "queue" | "both_watched" | "in_progress";
export type MovieSortOrder = "recent" | "alpha" | "genre" | "rating";

export interface MovieWallFilterState {
  format: MovieFormatFilter;
  genre: string;
  Aaron: MovieProgressFilter;
  Electra: MovieProgressFilter;
  addedBy: MovieAddedByFilter;
  query?: string;
  statusPreset?: MovieStatusPreset;
  sortBy?: MovieSortOrder;
}

export const DEFAULT_MOVIE_WALL_FILTERS: MovieWallFilterState = {
  format: "all",
  genre: "all",
  Aaron: "all",
  Electra: "all",
  addedBy: "all",
  query: "",
  statusPreset: "all",
  sortBy: "recent",
};

export const splitGenres = (genre?: string): string[] =>
  (genre ?? "")
    .split(/[,/|;]+/)
    .map((value) => value.trim())
    .filter(Boolean);

export const SERIES_TYPE_STRINGS = new Set([
  "series",
  "tv",
  "show",
  "tvshow",
  "tv show",
  "tv series",
  "tv-series",
  "tvseries",
  "episode",
  "miniseries",
  "mini-series",
  "tv mini series",
  "tv mini-series",
]);

export const isTvSeriesItem = (
  movie: Partial<Movie> & { type?: string; Type?: string },
): boolean => {
  // 1. YouTube is distinct
  if (movie.mediaType === "youtube" || movie.youtubeUrl) return false;

  // 2. Explicit series typing on mediaType or legacy type / Type
  const explicitType = (movie.mediaType || movie.type || movie.Type)?.trim().toLowerCase();
  if (explicitType && SERIES_TYPE_STRINGS.has(explicitType)) return true;

  // 3. Category inspection (TV Series, Miniseries, Anime, etc.)
  const cat = movie.category?.toLowerCase() ?? "";
  if (
    cat.includes("series") ||
    cat.includes("tv") ||
    cat.includes("show") ||
    cat.includes("miniseries") ||
    cat.includes("mini-series") ||
    cat.includes("anime") ||
    cat.includes("k-drama") ||
    cat.includes("kdrama")
  ) {
    return true;
  }

  // 4. Runtime patterns: e.g. "1 Season", "2 Seasons", "8 eps", "12 episodes", "min/ep"
  const runtime = movie.runtime?.toLowerCase() ?? "";
  if (
    runtime.includes("season") ||
    runtime.includes("ep") ||
    runtime.includes("series") ||
    runtime.includes("min/ep")
  ) {
    return true;
  }

  // 5. Year range: "2019–2023", "2020-", "2022–", etc.
  if (movie.year && /\d{4}\s*[–-]\s*(\d{4})?/.test(movie.year)) return true;

  // 6. Genre indicators from OMDb / IMDb: "Reality-TV", "Game-Show", "Talk-Show", "Mini-Series"
  const genre = movie.genre?.toLowerCase() ?? "";
  if (
    genre.includes("reality-tv") ||
    genre.includes("game-show") ||
    genre.includes("talk-show") ||
    genre.includes("mini-series") ||
    genre.includes("miniseries") ||
    genre.includes("tv series")
  ) {
    return true;
  }

  return false;
};

export const isYouTubeItem = (movie: Partial<Movie>): boolean => {
  if (movie.mediaType === "youtube") return true;
  if (movie.youtubeUrl) return true;
  const cat = movie.category?.toLowerCase() ?? "";
  if (cat.includes("youtube")) return true;
  return false;
};

export const getMovieWallGenres = (movies: Movie[]): string[] =>
  [...new Set(movies.flatMap((movie) => splitGenres(movie.genre)))].sort((a, b) =>
    a.localeCompare(b),
  );

export interface GenreCount {
  genre: string;
  count: number;
}

export const getMovieWallGenreCounts = (movies: Movie[]): GenreCount[] => {
  const counts = new Map<string, number>();
  for (const movie of movies) {
    const genres = splitGenres(movie.genre);
    for (const g of genres) {
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre));
};

export const hasActiveMovieWallFilters = (
  filters: MovieWallFilterState,
): boolean =>
  filters.format !== "all" ||
  filters.genre !== "all" ||
  filters.Aaron !== "all" ||
  filters.Electra !== "all" ||
  filters.addedBy !== "all" ||
  Boolean(filters.query?.trim()) ||
  Boolean(filters.statusPreset && filters.statusPreset !== "all");

export const getActiveFilterCount = (filters: MovieWallFilterState): number => {
  let count = 0;
  if (filters.format !== "all") count++;
  if (filters.genre !== "all") count++;
  if (filters.Aaron !== "all") count++;
  if (filters.Electra !== "all") count++;
  if (filters.addedBy !== "all") count++;
  if (filters.query?.trim()) count++;
  if (filters.statusPreset && filters.statusPreset !== "all") count++;
  return count;
};

const PROGRESS_CYCLE_ORDER: readonly MovieProgressFilter[] = [
  "all",
  "unwatched",
  "watching",
  "watched",
];

export const cycleProgressFilter = (
  current: MovieProgressFilter,
): MovieProgressFilter => {
  const index = PROGRESS_CYCLE_ORDER.indexOf(current);
  if (index === -1) return "unwatched";
  return PROGRESS_CYCLE_ORDER[(index + 1) % PROGRESS_CYCLE_ORDER.length];
};

export interface MovieWallOptionCounts {
  total: number;
  formats: Record<MovieFormatFilter, number>;
  presets: Record<MovieStatusPreset, number>;
  viewers: Record<User, Record<MovieProgressFilter, number>>;
  addedBy: Record<MovieAddedByFilter, number>;
}

export const getMovieWallOptionCounts = (
  movies: Movie[],
): MovieWallOptionCounts => {
  const counts: MovieWallOptionCounts = {
    total: movies.length,
    formats: {
      all: movies.length,
      movie: 0,
      series: 0,
      youtube: 0,
    },
    presets: {
      all: movies.length,
      queue: 0,
      in_progress: 0,
      both_watched: 0,
    },
    viewers: {
      Aaron: {
        all: movies.length,
        unwatched: 0,
        watching: 0,
        watched: 0,
      },
      Electra: {
        all: movies.length,
        unwatched: 0,
        watching: 0,
        watched: 0,
      },
    },
    addedBy: {
      all: movies.length,
      Aaron: 0,
      Electra: 0,
    },
  };

  for (const movie of movies) {
    const isTv = isTvSeriesItem(movie);
    const isYt = isYouTubeItem(movie);
    if (isTv) counts.formats.series++;
    if (isYt) counts.formats.youtube++;
    if (!isTv && !isYt) counts.formats.movie++;

    const watchedCount = movie.watchedBy.length;
    const isAnyWatching = (movie.watchingBy?.length ?? 0) > 0;
    if (watchedCount === 0 && !isAnyWatching) counts.presets.queue++;
    if (isAnyWatching) counts.presets.in_progress++;
    if (watchedCount >= 2) counts.presets.both_watched++;

    for (const user of ["Aaron", "Electra"] as const) {
      const isWatched = movie.watchedBy.some(
        (u) => u.toLowerCase() === user.toLowerCase(),
      );
      const isWatching = (movie.watchingBy ?? []).some(
        (u) => u.toLowerCase() === user.toLowerCase(),
      );
      if (isWatched) {
        counts.viewers[user].watched++;
      } else if (isWatching) {
        counts.viewers[user].watching++;
      } else {
        counts.viewers[user].unwatched++;
      }

      if (
        movie.addedBy &&
        movie.addedBy.toLowerCase() === user.toLowerCase()
      ) {
        counts.addedBy[user]++;
      }
    }
  }

  return counts;
};

export const sortMovieList = (
  movies: Movie[],
  sortBy: MovieSortOrder = "recent",
): Movie[] => {
  const sorted = [...movies];
  switch (sortBy) {
    case "alpha":
      return sorted.sort((a, b) =>
        (a.title || "").localeCompare(b.title || "", undefined, {
          sensitivity: "base",
        }),
      );
    case "genre":
      return sorted.sort((a, b) => {
        const genreA = (a.genre || "").trim().toLowerCase();
        const genreB = (b.genre || "").trim().toLowerCase();
        if (genreA !== genreB) {
          if (!genreA) return 1;
          if (!genreB) return -1;
          return genreA.localeCompare(genreB);
        }
        return (a.title || "").localeCompare(b.title || "", undefined, {
          sensitivity: "base",
        });
      });
    case "rating":
      return sorted.sort((a, b) => {
        const ratingA = parseFloat(a.imdbRating ?? "0") || 0;
        const ratingB = parseFloat(b.imdbRating ?? "0") || 0;
        return ratingB - ratingA;
      });
    case "recent":
    default:
      return sorted.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });
  }
};

export const filterMovieWall = (
  movies: Movie[],
  filters: MovieWallFilterState,
): Movie[] => {
  const filtered = movies.filter((movie) => {
    // 1. Text search query
    if (filters.query?.trim()) {
      const q = filters.query.trim().toLowerCase();
      const titleMatch = movie.title?.toLowerCase().includes(q);
      const directorMatch = movie.director?.toLowerCase().includes(q);
      const actorMatch = movie.actors?.toLowerCase().includes(q);
      const genreMatch = movie.genre?.toLowerCase().includes(q);
      const plotMatch = movie.plot?.toLowerCase().includes(q);
      if (!titleMatch && !directorMatch && !actorMatch && !genreMatch && !plotMatch) {
        return false;
      }
    }

    // 2. Media format
    if (filters.format !== "all") {
      const isTv = isTvSeriesItem(movie);
      const isYt = isYouTubeItem(movie);
      if (filters.format === "series" && !isTv) return false;
      if (filters.format === "youtube" && !isYt) return false;
      if (filters.format === "movie" && (isTv || isYt)) return false;
    }

    // 3. Genre
    if (filters.genre !== "all") {
      const genres = splitGenres(movie.genre);
      const target = filters.genre.toLowerCase();
      if (!genres.some((g) => g.toLowerCase() === target)) return false;
    }

    // 4. Status preset
    if (filters.statusPreset && filters.statusPreset !== "all") {
      const watchedCount = movie.watchedBy.length;
      const isWatching = (movie.watchingBy?.length ?? 0) > 0;
      if (filters.statusPreset === "queue" && (watchedCount > 0 || isWatching)) return false;
      if (filters.statusPreset === "both_watched" && watchedCount < 2) return false;
      if (filters.statusPreset === "in_progress" && !isWatching) return false;
    }

    // 5. Per-user watch progress (case-insensitive safe)
    for (const user of ["Aaron", "Electra"] as const) {
      const progress = filters[user];
      if (progress === "all") continue;
      const isWatched = movie.watchedBy.some((u) => u.toLowerCase() === user.toLowerCase());
      const isWatching = (movie.watchingBy ?? []).some((u) => u.toLowerCase() === user.toLowerCase());
      if (progress === "watched" && !isWatched) return false;
      if (progress === "watching" && !isWatching) return false;
      if (progress === "unwatched" && (isWatched || isWatching)) return false;
    }

    // 6. Added By (case-insensitive safe)
    if (filters.addedBy !== "all") {
      if (!movie.addedBy || movie.addedBy.toLowerCase() !== filters.addedBy.toLowerCase()) {
        return false;
      }
    }

    return true;
  });

  return sortMovieList(filtered, filters.sortBy ?? "recent");
};

export type MovieWallPlaceholderAction = "retry" | "clear" | "add";

export interface MovieWallPlaceholder {
  title: string;
  detail: string;
  action: MovieWallPlaceholderAction;
}

/**
 * Network and server failures usually come back as a degraded snapshot, not a thrown error.
 * An empty degraded snapshot is a failed load. Cached movies, and a successful empty list, are not.
 */
export function catalogLoadFailed(options: {
  error: unknown;
  degraded: boolean;
  movieCount: number;
}): boolean {
  if (options.error) return true;
  return options.degraded && options.movieCount === 0;
}

/** Empty wall copy. A failed load must not look like a watchlist that was never started. */
export function movieWallPlaceholder(options: {
  hasActiveFilters: boolean;
  loadFailed: boolean;
}): MovieWallPlaceholder {
  if (options.loadFailed) {
    return {
      title: "Couldn't load your movies",
      detail: "Check the connection, then try again.",
      action: "retry",
    };
  }
  if (options.hasActiveFilters) {
    return {
      title: "No matching titles",
      detail: "Try a broader combination or clear the wall filters.",
      action: "clear",
    };
  }
  return {
    title: "No movies yet",
    detail: "Add a movie or suggestion to fill this wall.",
    action: "add",
  };
}

/**
 * Playful touches for the Settings sheet: a colour and a little icon per genre, and a pixel
 * confetti burst for Pick a movie.
 */

export interface GenreLook {
  emoji: string;
  /** Hue (0–360) the chip is tinted with. */
  hue: number;
}

const GENRE_LOOKS: Record<string, GenreLook> = {
  action: { emoji: "💥", hue: 8 },
  adventure: { emoji: "🧭", hue: 32 },
  animation: { emoji: "🎨", hue: 285 },
  biography: { emoji: "📖", hue: 25 },
  comedy: { emoji: "😂", hue: 48 },
  crime: { emoji: "🕵️", hue: 220 },
  documentary: { emoji: "🎥", hue: 190 },
  drama: { emoji: "🎭", hue: 330 },
  family: { emoji: "🏡", hue: 135 },
  fantasy: { emoji: "🧚", hue: 265 },
  history: { emoji: "📜", hue: 36 },
  horror: { emoji: "👻", hue: 275 },
  music: { emoji: "🎵", hue: 305 },
  musical: { emoji: "🎶", hue: 305 },
  mystery: { emoji: "🔍", hue: 240 },
  romance: { emoji: "💘", hue: 345 },
  "sci-fi": { emoji: "🚀", hue: 200 },
  "science fiction": { emoji: "🚀", hue: 200 },
  sport: { emoji: "⚽", hue: 115 },
  thriller: { emoji: "🔪", hue: 355 },
  war: { emoji: "⚔️", hue: 18 },
  western: { emoji: "🤠", hue: 28 },
};

/** The look for a genre chip; unknown genres get a stable hue from their name. */
export function getGenreLook(genre: string): GenreLook {
  const key = genre.trim().toLowerCase();
  const known = GENRE_LOOKS[key];
  if (known) return known;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return { emoji: "🎬", hue: hash };
}

const CONFETTI_COLORS = ["#f5c451", "#38bdf8", "#f472b6", "#1f7a6d", "#f7f3e8", "#e2a93a"];
const CONFETTI_PIECES = 16;
const CONFETTI_MS = 900;

/**
 * A short burst of square pixel confetti from the middle of `origin`. It lives on the body so it
 * outlasts the Settings sheet closing. Skipped for reduced motion and on TV.
 */
export function burstConfetti(origin: Element | null) {
  if (!origin || typeof window === "undefined" || typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const root = document.documentElement;
  if (root.classList.contains("is-tv-runtime") || root.classList.contains("is-silk-browser")) return;
  const rect = origin.getBoundingClientRect();
  const burst = document.createElement("div");
  burst.className = "settings-confetti";
  burst.setAttribute("aria-hidden", "true");
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  for (let index = 0; index < CONFETTI_PIECES; index += 1) {
    const piece = document.createElement("i");
    const angle = (index / CONFETTI_PIECES) * Math.PI * 2 + Math.random() * 0.4;
    const distance = 60 + Math.random() * 70;
    piece.style.setProperty("--dx", `${Math.round(Math.cos(angle) * distance)}px`);
    piece.style.setProperty("--dy", `${Math.round(Math.sin(angle) * distance - 30)}px`);
    piece.style.setProperty("--spin", `${Math.round(Math.random() * 540 - 270)}deg`);
    piece.style.background = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
    burst.appendChild(piece);
  }
  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), CONFETTI_MS);
}
