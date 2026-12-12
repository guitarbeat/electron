import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Movie } from "../../apps/web/src/shared/types.js";
import {
  buildCatalogMetas,
  buildStremioManifest,
  isSharedSeen,
  parseStremioExtra,
  planLibraryMerge,
  readStremioCredentials,
  resolveStremioTitle,
  ResolverCache,
  selectCatalogMovies,
  toMergeTitles,
  type JsonFetcher,
  type StremioLibraryItem,
} from "./stremio.js";

const movie = (overrides: Partial<Movie>): Movie => ({
  id: overrides.id ?? overrides.title ?? "m",
  title: "Untitled",
  addedBy: "Aaron",
  watchedBy: [],
  watchingBy: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

/** Cinemeta stub: known ids per type, plus search results keyed by type. */
const cinemeta = (
  known: Record<string, "movie" | "series">,
  search: Record<string, Array<{ id: string; name: string; releaseInfo?: string }>> = {},
): { fetchJson: JsonFetcher; calls: string[] } => {
  const calls: string[] = [];
  const fetchJson: JsonFetcher = async (url) => {
    calls.push(url);
    const meta = /\/meta\/(movie|series)\/(tt\d+)\.json$/.exec(url);
    if (meta) {
      const [, type, id] = meta;
      if (type === "series") {
        return known[id] === "series" ? { meta: { id, imdb_id: id, type, name: id } } : {};
      }
      // Mirrors Cinemeta: the movie endpoint can return an unrelated title for series ids.
      return { meta: { id, imdb_id: id, type, name: known[id] === "movie" ? id : "Unrelated" } };
    }
    const catalog = /\/catalog\/(movie|series)\/top\/search=/.exec(url);
    if (catalog) return { metas: search[catalog[1]] ?? [] };
    return null;
  };
  return { fetchJson, calls };
};

const libraryItem = (overrides: Partial<StremioLibraryItem>): StremioLibraryItem => ({
  _id: "tt0000001",
  name: "Existing",
  type: "movie",
  poster: "https://img/p.jpg",
  removed: false,
  temp: false,
  _ctime: "2025-01-01T00:00:00.000Z",
  _mtime: "2025-01-01T00:00:00.000Z",
  state: {
    lastWatched: "2025-06-01T00:00:00.000Z",
    timeWatched: 1200,
    timeOffset: 3456,
    overallTimeWatched: 1200,
    timesWatched: 0,
    flaggedWatched: 0,
    duration: 7200,
    video_id: "tt0000001",
    watched: "tt0000001:1:abc",
    noNotif: false,
  },
  ...overrides,
});

describe("buildStremioManifest", () => {
  it("declares catalog-only resources with IMDb ids for all six catalogs", () => {
    const manifest = buildStremioManifest();
    assert.deepEqual(manifest.resources, ["catalog"]);
    assert.deepEqual(manifest.types, ["movie", "series"]);
    assert.deepEqual(manifest.idPrefixes, ["tt"]);
    assert.equal(manifest.catalogs.length, 6);
    assert.deepEqual(
      manifest.catalogs.map((catalog) => catalog.type + "/" + catalog.id),
      [
        "movie/electron-watching",
        "series/electron-watching",
        "movie/electron-queue",
        "series/electron-queue",
        "movie/electron-all",
        "series/electron-all",
      ],
    );
  });
});

describe("selectCatalogMovies", () => {
  const movies = [
    movie({ title: "Queued", createdAt: "2026-01-01T00:00:00.000Z" }),
    movie({ title: "Half seen", watchedBy: ["Aaron"], createdAt: "2026-01-03T00:00:00.000Z" }),
    movie({ title: "Watching", watchingBy: ["Electra"] }),
    movie({ title: "Shared seen", watchedBy: ["Aaron", "Electra"] }),
    movie({ title: "Clip", mediaType: "youtube" }),
  ];

  it("splits watching, queue, and all while skipping YouTube entries", () => {
    const titles = (id: Parameters<typeof selectCatalogMovies>[1]) =>
      selectCatalogMovies(movies, id).map((m) => m.title);
    assert.deepEqual(titles("electron-watching"), ["Watching"]);
    assert.deepEqual(titles("electron-queue"), ["Half seen", "Queued"]);
    assert.equal(titles("electron-all").length, 4);
    assert.ok(!titles("electron-all").includes("Clip"));
  });

  it("identifies Shared Seen titles", () => {
    assert.equal(isSharedSeen(movies[3]), true);
    assert.equal(isSharedSeen(movies[1]), false);
  });
});

describe("parseStremioExtra", () => {
  it("reads skip from the extra segment", () => {
    assert.deepEqual(parseStremioExtra("skip=100"), { skip: 100 });
    assert.deepEqual(parseStremioExtra("genre=Drama&skip=-4"), { skip: 0 });
    assert.deepEqual(parseStremioExtra(undefined), { skip: 0 });
  });
});

describe("resolveStremioTitle", () => {
  it("prefers the stored IMDb id and keeps its confirmed type", async () => {
    const { fetchJson } = cinemeta({ tt0111161: "movie" });
    const resolved = await resolveStremioTitle(
      movie({ title: "Shawshank", imdbID: "tt0111161", year: "1994", posterUrl: "https://p/1.jpg" }),
      { fetchJson, cache: new ResolverCache() },
    );
    assert.equal(resolved?.id, "tt0111161");
    assert.equal(resolved?.type, "movie");
    assert.equal(resolved?.poster, "https://p/1.jpg");
    assert.equal(resolved?.releaseInfo, "1994");
  });

  it("corrects TV shows that were saved as movies", async () => {
    const { fetchJson } = cinemeta({ tt0903747: "series" });
    const resolved = await resolveStremioTitle(
      movie({ title: "Breaking Bad", imdbID: "tt0903747", mediaType: "movie" }),
      { fetchJson, cache: new ResolverCache() },
    );
    assert.equal(resolved?.type, "series");
  });

  it("keeps a stored id when Cinemeta is unreachable", async () => {
    const resolved = await resolveStremioTitle(
      movie({ title: "Offline", imdbID: "tt1234567", category: "TV Series" }),
      { fetchJson: async () => null, cache: new ResolverCache() },
    );
    assert.deepEqual([resolved?.id, resolved?.type], ["tt1234567", "series"]);
  });

  it("falls back to an exact-name Cinemeta search and caches the answer", async () => {
    const { fetchJson, calls } = cinemeta({}, {
      movie: [{ id: "tt9999999", name: "Something Else" }],
      series: [{ id: "tt0386676", name: "The Office", releaseInfo: "2005–2013" }],
    });
    const cache = new ResolverCache();
    const office = movie({ title: "The Office", year: "2005" });
    const first = await resolveStremioTitle(office, { fetchJson, cache });
    const callCount = calls.length;
    const second = await resolveStremioTitle(office, { fetchJson, cache });
    assert.deepEqual([first?.id, first?.type], ["tt0386676", "series"]);
    assert.equal(second?.id, "tt0386676");
    assert.equal(calls.length, callCount, "second lookup should be served from cache");
  });

  it("skips titles that cannot resolve to a tt id, and YouTube entries", async () => {
    const options = { fetchJson: async () => ({ metas: [] }), cache: new ResolverCache() };
    assert.equal(await resolveStremioTitle(movie({ title: "Nope" }), options), null);
    assert.equal(
      await resolveStremioTitle(movie({ title: "Clip", mediaType: "youtube", imdbID: "tt1111111" }), options),
      null,
    );
  });
});

describe("buildCatalogMetas", () => {
  it("returns Stremio metas for the requested type only", async () => {
    const { fetchJson } = cinemeta({ tt0000001: "movie", tt0000002: "series" });
    const movies = [
      movie({ title: "Film", imdbID: "tt0000001", year: "2001", plot: "A film.", posterUrl: "https://p/f.jpg", genre: "Drama, Comedy" }),
      movie({ title: "Show", imdbID: "tt0000002", mediaType: "series" }),
    ];
    const metas = await buildCatalogMetas(movies, "movie", "electron-all", 0, {
      fetchJson,
      cache: new ResolverCache(),
    });
    assert.deepEqual(metas, [
      {
        id: "tt0000001",
        type: "movie",
        name: "Film",
        posterShape: "poster",
        poster: "https://p/f.jpg",
        releaseInfo: "2001",
        description: "A film.",
        genres: ["Drama", "Comedy"],
      },
    ]);
  });
});

describe("planLibraryMerge", () => {
  const now = new Date("2026-12-12T12:00:00.000Z");

  it("adds missing titles and flags Shared Seen ones watched", () => {
    const plan = planLibraryMerge(
      [],
      [
        { id: "tt1", type: "movie", name: "One", sharedSeen: true },
        { id: "tt2", type: "series", name: "Two", sharedSeen: false },
      ],
      now,
    );
    assert.equal(plan.added, 2);
    assert.equal(plan.watched, 1);
    const [one, two] = plan.changes;
    assert.equal(one.removed, false);
    assert.equal(one.temp, false);
    assert.equal(one.state.flaggedWatched, 1);
    assert.equal(one.state.timesWatched, 1);
    assert.equal(two.state.flaggedWatched, 0);
    assert.equal(two.type, "series");
  });

  it("marks Shared Seen watched while preserving progress fields", () => {
    const existing = libraryItem({ removed: true, state: { ...libraryItem({}).state, timesWatched: 3 } });
    const plan = planLibraryMerge(
      [existing],
      [{ id: existing._id, type: "movie", name: "Existing", sharedSeen: true }],
      now,
    );
    assert.equal(plan.updated, 1);
    assert.equal(plan.watched, 1);
    const [next] = plan.changes;
    assert.equal(next.removed, false);
    assert.equal(next.state.flaggedWatched, 1);
    assert.equal(next.state.timesWatched, 3);
    assert.equal(next.state.video_id, existing.state.video_id);
    assert.equal(next.state.timeOffset, existing.state.timeOffset);
    assert.equal(next.state.watched, existing.state.watched);
    assert.equal(next.state.overallTimeWatched, existing.state.overallTimeWatched);
    assert.equal(next._mtime, now.toISOString());
    assert.equal(existing.removed, true, "input items must not be mutated");
  });

  it("never un-watches and leaves matching items untouched", () => {
    const watched = libraryItem({ state: { ...libraryItem({}).state, flaggedWatched: 1, timesWatched: 2 } });
    const plan = planLibraryMerge(
      [watched],
      [{ id: watched._id, type: "movie", name: "Existing", sharedSeen: false }],
      now,
    );
    assert.deepEqual([plan.added, plan.updated, plan.unchanged, plan.changes.length], [0, 0, 1, 0]);
  });

  it("collapses duplicate Electron rows that share an IMDb id", () => {
    const base = { type: "movie" as const, name: "Dup" };
    const titles = toMergeTitles([
      { ...base, id: "tt5", movie: movie({ title: "A" }) },
      { ...base, id: "tt5", movie: movie({ title: "B", watchedBy: ["Aaron", "Electra"] }) },
    ]);
    assert.equal(titles.length, 1);
    assert.equal(titles[0].sharedSeen, true);
  });
});

describe("readStremioCredentials", () => {
  it("prefers an auth key, then email + password, else null", () => {
    assert.deepEqual(readStremioCredentials({ STREMIO_AUTH_KEY: " key " }), { authKey: "key" });
    assert.deepEqual(
      readStremioCredentials({ STREMIO_EMAIL: "a@b.c", STREMIO_PASSWORD: "pw" }),
      { email: "a@b.c", password: "pw" },
    );
    assert.equal(readStremioCredentials({ STREMIO_EMAIL: "a@b.c" }), null);
  });
});
