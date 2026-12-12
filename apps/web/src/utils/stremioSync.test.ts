import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildStremioInstallUrl,
  buildStremioManifestUrl,
  describeStremioSync,
  requestStremioSync,
} from "./stremioSync.js";

describe("stremioSync helpers", () => {
  it("builds manifest and stremio:// install URLs", () => {
    const manifest = buildStremioManifestUrl("https://electron.alw.lol/");
    assert.equal(manifest, "https://electron.alw.lol/stremio/manifest.json");
    assert.equal(buildStremioInstallUrl(manifest), "stremio://electron.alw.lol/stremio/manifest.json");
  });

  it("summarises a sync result", () => {
    assert.equal(
      describeStremioSync({
        dryRun: false,
        total: 3,
        added: 1,
        updated: 2,
        unchanged: 0,
        watched: 1,
        sharedSeen: 1,
        unresolved: ["X"],
      }),
      "Stremio library synced: 1 added · 2 updated · 1 marked watched · 1 not found.",
    );
  });

  it("POSTs with the session token and surfaces server errors", async () => {
    let seen: RequestInit | undefined;
    const ok = (async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ added: 0, updated: 0, watched: 0, unresolved: [] }), { status: 200 });
    }) as typeof fetch;
    await requestStremioSync(ok, "tok");
    assert.equal(seen?.method, "POST");
    assert.equal((seen?.headers as Record<string, string>).Authorization, "Bearer tok");

    const fail = (async () =>
      new Response(JSON.stringify({ error: "Profile session required." }), { status: 401 })) as typeof fetch;
    await assert.rejects(requestStremioSync(fail, null), /Profile session required/);
  });
});
