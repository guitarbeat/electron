import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Movie } from "../../apps/web/src/shared/types.js";
import { createProfileToken } from "../_lib/session.js";
import { ResolverCache, type StremioLibraryItem } from "../_lib/stremio.js";
import { resolveAddonPath, stremioAddonHandler } from "./addon.js";
import { stremioSyncHandler, type StremioSyncDeps } from "./sync.js";

const movies: Movie[] = [
  {
    id: "1",
    title: "Seen Together",
    addedBy: "Aaron",
    watchedBy: ["Aaron", "Electra"],
    createdAt: "2026-01-02T00:00:00.000Z",
    imdbID: "tt0000001",
  },
  {
    id: "2",
    title: "Up Next",
    addedBy: "Electra",
    watchedBy: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    imdbID: "tt0000002",
  },
  {
    id: "3",
    title: "Mystery Entry",
    addedBy: "Electra",
    watchedBy: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const offlineResolve = () => ({
  fetchJson: async () => null,
  cache: new ResolverCache(),
});

describe("stremio add-on routes", () => {
  it("resolves rewritten and direct paths", () => {
    assert.equal(
      resolveAddonPath(new Request("https://x/api/stremio/addon?stremioPath=catalog/movie/electron-all.json")),
      "catalog/movie/electron-all.json",
    );
    assert.equal(resolveAddonPath(new Request("https://x/stremio/manifest.json")), "manifest.json");
  });

  it("serves the manifest with open CORS and cache headers", async () => {
    const res = await stremioAddonHandler(new Request("https://x/stremio/manifest.json"), {
      readMovies: async () => movies,
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.match(res.headers.get("cache-control") ?? "", /max-age=3600/);
    const body = (await res.json()) as { id: string; catalogs: unknown[] };
    assert.equal(body.id, "lol.alw.electron.catalog");
    assert.equal(body.catalogs.length, 6);
  });

  it("serves catalog metas, honouring skip", async () => {
    const deps = { readMovies: async () => movies, resolveOptions: offlineResolve() };
    const res = await stremioAddonHandler(
      new Request("https://x/stremio/catalog/movie/electron-queue.json"),
      deps,
    );
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    const body = (await res.json()) as { metas: Array<{ id: string; type: string; name: string }> };
    assert.deepEqual(body.metas.map((meta) => [meta.id, meta.type, meta.name]), [
      ["tt0000002", "movie", "Up Next"],
    ]);

    const skipped = await stremioAddonHandler(
      new Request("https://x/stremio/catalog/movie/electron-all/skip=100.json"),
      deps,
    );
    assert.deepEqual(await skipped.json(), { metas: [] });
  });

  it("returns empty metas for unknown catalogs and 404 for unknown paths", async () => {
    const deps = { readMovies: async () => movies };
    const unknown = await stremioAddonHandler(new Request("https://x/stremio/catalog/movie/nope.json"), deps);
    assert.deepEqual(await unknown.json(), { metas: [] });
    const missing = await stremioAddonHandler(new Request("https://x/stremio/meta/movie/tt1.json"), deps);
    assert.equal(missing.status, 404);
  });
});

const signedInRequest = (body: unknown = {}, headers: Record<string, string> = {}) =>
  new Request("https://electron.test/api/stremio/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + createProfileToken("Aaron"),
      ...headers,
    },
    body: JSON.stringify(body),
  });

const syncDeps = (
  library: StremioLibraryItem[] = [],
  overrides: Partial<StremioSyncDeps> = {},
): StremioSyncDeps & { calls: Array<{ method: string; body: Record<string, unknown> }> } => {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  return {
    calls,
    readMovies: async () => movies,
    readCredentials: () => ({ email: "me@example.com", password: "hunter2" }),
    post: async (method, body) => {
      calls.push({ method, body });
      if (method === "login") return { authKey: "secret-auth-key" };
      if (method === "datastoreGet") return library;
      if (method === "datastorePut") return { success: true };
      throw new Error("unexpected " + method);
    },
    resolveOptions: offlineResolve(),
    now: () => new Date("2026-12-12T00:00:00.000Z"),
    ...overrides,
  };
};

describe("POST /api/stremio/sync", () => {
  it("rejects non-POST requests", async () => {
    const res = await stremioSyncHandler(new Request("https://electron.test/api/stremio/sync"), syncDeps());
    assert.equal(res.status, 405);
  });

  it("returns 401 without a profile session", async () => {
    const deps = syncDeps();
    const res = await stremioSyncHandler(
      new Request("https://electron.test/api/stremio/sync", { method: "POST", body: "{}" }),
      deps,
    );
    assert.equal(res.status, 401);
    assert.equal(deps.calls.length, 0);
  });

  it("returns 403 for cross-origin requests", async () => {
    const res = await stremioSyncHandler(
      signedInRequest({}, { Origin: "https://evil.example" }),
      syncDeps(),
    );
    assert.equal(res.status, 403);
  });

  it("returns 503 when Stremio credentials are not configured", async () => {
    const res = await stremioSyncHandler(signedInRequest(), syncDeps([], { readCredentials: () => null }));
    assert.equal(res.status, 503);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, "stremio_not_configured");
  });

  it("previews counts on dryRun without writing", async () => {
    const deps = syncDeps();
    const res = await stremioSyncHandler(signedInRequest({ dryRun: true }), deps);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, {
      dryRun: true,
      total: 2,
      added: 2,
      updated: 0,
      unchanged: 0,
      watched: 1,
      sharedSeen: 1,
      unresolved: ["Mystery Entry"],
    });
    assert.ok(!deps.calls.some((call) => call.method === "datastorePut"));
  });

  it("writes a non-destructive merge and never leaks the auth key", async () => {
    const existing: StremioLibraryItem = {
      _id: "tt0000001",
      name: "Seen Together",
      type: "movie",
      removed: true,
      temp: false,
      _mtime: "2025-01-01T00:00:00.000Z",
      state: { flaggedWatched: 0, timesWatched: 0, timeOffset: 900, video_id: "tt0000001" },
    };
    const deps = syncDeps([existing]);
    const res = await stremioSyncHandler(signedInRequest(), deps);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!text.includes("secret-auth-key"));
    assert.ok(!text.includes("hunter2"));
    const body = JSON.parse(text) as Record<string, unknown>;
    assert.deepEqual([body.added, body.updated, body.watched], [1, 1, 1]);

    const put = deps.calls.find((call) => call.method === "datastorePut");
    assert.ok(put);
    const changes = put.body.changes as StremioLibraryItem[];
    const restored = changes.find((item) => item._id === "tt0000001");
    assert.equal(restored?.removed, false);
    assert.equal(restored?.state.flaggedWatched, 1);
    assert.equal(restored?.state.timeOffset, 900);
    assert.equal(restored?.state.video_id, "tt0000001");
  });

  it("maps upstream Stremio failures to 502", async () => {
    const { StremioApiError } = await import("../_lib/stremio.js");
    const res = await stremioSyncHandler(
      signedInRequest(),
      syncDeps([], {
        post: async () => {
          throw new StremioApiError("Stremio login failed (HTTP 401).", 401);
        },
      }),
    );
    assert.equal(res.status, 502);
  });
});
