import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import type { Movie } from "../../shared/types.ts";
import {
  catalogLoadFailed,
  cycleProgressFilter,
  DEFAULT_MOVIE_WALL_FILTERS,
  filterMovieWall,
  getGenreLook,
  getMovieWallGenres,
  getMovieWallOptionCounts,
  movieWallPlaceholder,
} from "./movieWallUtils.ts";

const movies: Movie[] = [
  { id: "1", title: "Night House", addedBy: "Aaron", watchedBy: ["Aaron"], createdAt: "2026-01-01", genre: "Horror, Mystery", mediaType: "movie" },
  { id: "2", title: "Dark", addedBy: "Electra", watchedBy: ["Aaron", "Electra"], createdAt: "2026-01-02", genre: "Drama, Mystery", mediaType: "series" },
  { id: "3", title: "Raw", addedBy: "Electra", watchedBy: [], createdAt: "2026-01-03", genre: "Drama, Horror" },
];

describe("movieWallFilterUtils", () => {
  it("filters the wall across format, genre, and viewer dimensions", () => {
    assert.deepEqual(
      filterMovieWall(movies, { ...DEFAULT_MOVIE_WALL_FILTERS, format: "movie", genre: "Horror", Aaron: "watched" }).map((m) => m.id),
      ["1"],
    );
  });

  it("supports independent progress and added-by filters", () => {
    const withWatching = movies.map((m, idx) =>
      idx === 2 ? { ...m, watchingBy: ["Electra"] as Movie["watchingBy"] } : m,
    );
    assert.deepEqual(filterMovieWall(withWatching, { ...DEFAULT_MOVIE_WALL_FILTERS, Aaron: "watched", Electra: "watched" }).map((m) => m.id), ["2"]);
    assert.deepEqual(filterMovieWall(withWatching, { ...DEFAULT_MOVIE_WALL_FILTERS, Electra: "watching" }).map((m) => m.id), ["3"]);
    assert.deepEqual(filterMovieWall(withWatching, { ...DEFAULT_MOVIE_WALL_FILTERS, Aaron: "unwatched" }).map((m) => m.id), ["3"]);
    assert.deepEqual(filterMovieWall(withWatching, { ...DEFAULT_MOVIE_WALL_FILTERS, addedBy: "Aaron" }).map((m) => m.id), ["1"]);
  });

  it("builds a unique alphabetical genre list", () => {
    assert.deepEqual(getMovieWallGenres(movies), ["Drama", "Horror", "Mystery"]);
  });

  it("filters by text search query across title, director, and genre", () => {
    assert.deepEqual(filterMovieWall(movies, { ...DEFAULT_MOVIE_WALL_FILTERS, query: "dark" }).map((m) => m.id), ["2"]);
  });

  it("supports smart TV series detection even without explicit mediaType", () => {
    const sample = [
      { id: "s1", title: "Severance", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01", category: "TV Series" },
      { id: "m1", title: "Inception", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01" },
      { id: "y1", title: "Video Essay", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01", youtubeUrl: "https://youtu.be/xyz" },
    ] as Movie[];
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, format: "series" }).map((m) => m.id), ["s1"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, format: "movie" }).map((m) => m.id), ["m1"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, format: "youtube" }).map((m) => m.id), ["y1"]);
  });

  it("handles status presets (queue, both_watched, in_progress)", () => {
    const sample = [
      { id: "q1", title: "In Queue", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01" },
      { id: "p1", title: "Watching", addedBy: "Aaron", watchedBy: [], watchingBy: ["Aaron"], createdAt: "2026-01-01" },
      { id: "w1", title: "Finished", addedBy: "Aaron", watchedBy: ["Aaron", "Electra"], createdAt: "2026-01-01" },
    ] as Movie[];
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, statusPreset: "queue" }).map((m) => m.id), ["q1"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, statusPreset: "in_progress" }).map((m) => m.id), ["p1"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, statusPreset: "both_watched" }).map((m) => m.id), ["w1"]);
  });

  it("sorts movie list by date added, alphabetical, genre, and rating", () => {
    const sample = [
      { id: "m1", title: "Zodiac", createdAt: "2026-01-01", genre: "Crime, Mystery", imdbRating: "7.7", watchedBy: [] },
      { id: "m2", title: "Alien", createdAt: "2026-01-03", genre: "Sci-Fi, Horror", imdbRating: "8.5", watchedBy: [] },
      { id: "m3", title: "Babylon", createdAt: "2026-01-02", genre: "Comedy, Drama", imdbRating: "7.1", watchedBy: [] },
    ] as Movie[];
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, sortBy: "recent" }).map((m) => m.id), ["m2", "m3", "m1"]);
    const byAlpha = filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, sortBy: "alpha" });
    assert.deepEqual(byAlpha.map((m) => m.title), ["Alien", "Babylon", "Zodiac"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, sortBy: "genre" }).map((m) => m.title), ["Babylon", "Zodiac", "Alien"]);
    assert.deepEqual(filterMovieWall(sample, { ...DEFAULT_MOVIE_WALL_FILTERS, sortBy: "rating" }).map((m) => m.id), ["m2", "m1", "m3"]);
  });

  it("computes live option counts and cycles progress filters", () => {
    const sample = [
      { id: "1", title: "Film A", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01", mediaType: "movie" },
      { id: "2", title: "Show B", addedBy: "Electra", watchedBy: ["Aaron", "Electra"], createdAt: "2026-01-02", mediaType: "series" },
      { id: "3", title: "Essay C", addedBy: "Electra", watchedBy: [], watchingBy: ["Aaron"], createdAt: "2026-01-03", mediaType: "youtube" },
    ] as Movie[];
    const counts = getMovieWallOptionCounts(sample);
    assert.equal(counts.total, 3);
    assert.deepEqual(counts.formats, { all: 3, movie: 1, series: 1, youtube: 1 });
    assert.deepEqual(counts.presets, { all: 3, queue: 1, in_progress: 1, both_watched: 1 });
    assert.deepEqual(counts.viewers.Aaron, { all: 3, unwatched: 1, watching: 1, watched: 1 });
    assert.deepEqual(counts.viewers.Electra, { all: 3, unwatched: 2, watching: 0, watched: 1 });
    assert.deepEqual(counts.addedBy, { all: 3, Aaron: 1, Electra: 2 });
    assert.equal(cycleProgressFilter("all"), "unwatched");
    assert.equal(cycleProgressFilter("unwatched"), "watching");
    assert.equal(cycleProgressFilter("watching"), "watched");
    assert.equal(cycleProgressFilter("watched"), "all");
  });

  it("searches cast names case-insensitively and intersects with status filters", () => {
    const castMovies = [
      { id: "cast-1", title: "Arrival", actors: "Amy Adams, Jeremy Renner", watchedBy: [], addedBy: "Aaron", createdAt: "2026-01-01" },
      { id: "cast-2", title: "Other", actors: "Amy Adams", watchedBy: ["Aaron", "Electra"], addedBy: "Electra", createdAt: "2026-01-02" },
    ] as Movie[];
    assert.deepEqual(
      filterMovieWall(castMovies, { ...DEFAULT_MOVIE_WALL_FILTERS, query: "  AMY ADAMS  ", statusPreset: "queue" }).map((m) => m.id),
      ["cast-1"],
    );
    assert.equal(filterMovieWall(castMovies, { ...DEFAULT_MOVIE_WALL_FILTERS, query: "no such actor" }).length, 0);
  });
});

describe("movieWallPlaceholder", () => {
test("a failed load is not described as an empty watchlist", () => {
  assert.deepEqual(movieWallPlaceholder({ hasActiveFilters: false, loadFailed: true }), {
    title: "Couldn't load your movies",
    detail: "Check the connection, then try again.",
    action: "retry",
  });
});

test("a degraded empty snapshot is a failed load, not an empty watchlist", () => {
  assert.equal(
    catalogLoadFailed({ error: null, degraded: true, movieCount: 0 }),
    true,
  );
  assert.equal(
    movieWallPlaceholder({
      hasActiveFilters: false,
      loadFailed: catalogLoadFailed({ error: null, degraded: true, movieCount: 0 }),
    }).action,
    "retry",
  );
});

test("a degraded snapshot that still has movies keeps the catalog", () => {
  assert.equal(
    catalogLoadFailed({ error: null, degraded: true, movieCount: 4 }),
    false,
  );
});

test("a successful empty list is not a failed load", () => {
  assert.equal(
    catalogLoadFailed({ error: null, degraded: false, movieCount: 0 }),
    false,
  );
});

test("filters still explain an empty result when the catalog loaded", () => {
  assert.equal(
    movieWallPlaceholder({ hasActiveFilters: true, loadFailed: false }).action,
    "clear",
  );
});

test("a failed load wins over an active filter", () => {
  assert.equal(
    movieWallPlaceholder({ hasActiveFilters: true, loadFailed: true }).action,
    "retry",
  );
});

test("a real empty catalog invites the first add", () => {
  assert.equal(movieWallPlaceholder({ hasActiveFilters: false, loadFailed: false }).action, "add");
});
});

describe("settingsFun", () => {
describe("getGenreLook", () => {
  it("gives known genres their own icon and colour, case-insensitively", () => {
    assert.deepStrictEqual(getGenreLook("Sci-Fi"), { emoji: "🚀", hue: 200 });
    assert.deepStrictEqual(getGenreLook("  horror "), getGenreLook("Horror"));
    assert.notStrictEqual(getGenreLook("Action").hue, getGenreLook("Drama").hue);
  });

  it("gives unknown genres a stable hue from their name", () => {
    const first = getGenreLook("Kaiju");
    assert.strictEqual(first.emoji, "🎬");
    assert.deepStrictEqual(getGenreLook("kaiju"), first);
    assert.ok(first.hue >= 0 && first.hue < 360);
  });
});
});
