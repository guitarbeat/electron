import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { STATE_SCOPES } from "../apps/web/src/services/state.js";
import agentHandler from "./agent.js";
import { diagnosticsHandler } from "./diagnostics.js";
import {
  profileSessionHandler,
  type ProfileSessionDeps,
} from "./session/profile.js";
import { USER_OPTIONS } from "./_lib/common.js";
import {
  buildProfileCookie,
  getSessionSigningSecret,
  hashPin,
} from "./_lib/session.js";
import {
  installSharedStateMemoryStoreForTests,
  invalidateSharedStateCache,
} from "./_lib/sharedStateStore.js";
import { createReadHandler } from "./_lib/stateEngine.js";
import {
  getPinCoverageState,
  getScopeDefinition,
  PinStateUnavailableError,
  verifyProfilePin,
} from "./_lib/state.js";

const [AARON, OTHER_USER] = USER_OPTIONS;

const withSession = (url: string, init: RequestInit = {}): Request => {
  const cookie = buildProfileCookie(new Request(url), AARON).split(";")[0];
  const headers = new Headers(init.headers);
  headers.set("cookie", cookie);
  return new Request(url, { ...init, headers });
};

const movieFixture = JSON.stringify([
  {
    id: "secret-movie",
    title: "Private Watchlist Entry",
    addedBy: AARON,
    createdAt: "2025-01-01T00:00:00Z",
    category: "Must Watch",
  },
]);

describe("security: /api/state reads require a profile session", () => {
  for (const scope of STATE_SCOPES) {
    it(`returns 401 for unauthenticated GET /api/state/${scope}`, async () => {
      const res = await createReadHandler(scope)(
        new Request(`http://localhost/api/state/${scope}`),
      );
      assert.equal(res.status, 401);
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal("data" in body, false);
    });
  }

  it("rejects a forged bearer token", async () => {
    const res = await createReadHandler("messages")(
      new Request("http://localhost/api/state/messages", {
        headers: { authorization: "Bearer forged.token" },
      }),
    );
    assert.equal(res.status, 401);
  });

  it("does not leak stored data to unauthenticated callers but serves it with a session", async () => {
    const store = installSharedStateMemoryStoreForTests({
      [getScopeDefinition("movies").filename]: movieFixture,
    });
    try {
      const anon = await createReadHandler("movies")(
        new Request("http://localhost/api/state/movies"),
      );
      assert.equal(anon.status, 401);
      assert.equal((await anon.text()).includes("Private Watchlist Entry"), false);

      const authed = await createReadHandler("movies")(
        withSession("http://localhost/api/state/movies"),
      );
      assert.equal(authed.status, 200);
      const body = (await authed.json()) as { data: Array<{ id: string }> };
      assert.deepEqual(
        body.data.map((movie) => movie.id),
        ["secret-movie"],
      );
    } finally {
      store.dispose();
    }
  });

  it("accepts the session token as a bearer header (web/TV clients)", async () => {
    const cookie = buildProfileCookie(new Request("http://localhost/"), AARON);
    const token = cookie.split(";")[0].split("=").slice(1).join("=");
    const res = await createReadHandler("messages")(
      new Request("http://localhost/api/state/messages", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    assert.equal(res.status, 200);
  });
});

describe("security: public agent catalog", () => {
  it("never exposes place coordinates", async () => {
    const store = installSharedStateMemoryStoreForTests({
      [getScopeDefinition("places").filename]: JSON.stringify([
        {
          id: "p1",
          name: "Secret Spot",
          createdAt: "2025-01-01T00:00:00Z",
          lat: 30.2672,
          lng: -97.7431,
        },
      ]),
    });
    try {
      const res = await agentHandler(
        new Request("http://localhost/api/agent/v1/catalog/places"),
      );
      assert.equal(res.status, 200);
      const text = await res.text();
      const body = JSON.parse(text) as { data: Array<Record<string, unknown>> };
      assert.equal(body.data.length, 1);
      assert.equal("lat" in body.data[0], false);
      assert.equal("lng" in body.data[0], false);
      assert.equal(text.includes("30.2672"), false);
      assert.equal(text.includes("-97.7431"), false);
    } finally {
      store.dispose();
    }
  });
});

describe("security: PIN state fails closed", () => {
  it("getPinCoverageState throws PinStateUnavailableError when the DB is unreachable", async () => {
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://invalid:invalid@127.0.0.1:1/invalid";
    invalidateSharedStateCache();
    try {
      await assert.rejects(getPinCoverageState(), PinStateUnavailableError);
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = original;
      invalidateSharedStateCache();
    }
  });

  it("verifyProfilePin never succeeds when no hash is stored", async () => {
    const store = installSharedStateMemoryStoreForTests({
      [getScopeDefinition("pins").filename]: JSON.stringify({
        [AARON]: hashPin("2468"),
      }),
    });
    try {
      assert.equal(await verifyProfilePin(AARON, "2468"), true);
      assert.equal(await verifyProfilePin(AARON, "0000"), false);
      assert.equal(await verifyProfilePin(OTHER_USER, "2468"), false);
      assert.equal(await verifyProfilePin(OTHER_USER, undefined), false);
    } finally {
      store.dispose();
    }
  });

  const baseDeps = (overrides: Partial<ProfileSessionDeps> = {}): ProfileSessionDeps => ({
    getPinCoverageState: async () => ({
      pinProtectedUsers: [AARON],
      usersMissingPins: [],
      pinCoverageComplete: true,
    }),
    verifyProfilePin: async () => false,
    getPinAttemptRecord: async () => ({ failures: 0, lockedUntil: null }),
    registerPinFailure: async () => ({ failures: 1, lockedUntil: null }),
    clearPinAttempts: async () => undefined,
    ...overrides,
  });

  const loginRequest = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("http://localhost/api/session/profile", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  it("returns 503 and issues no session when PIN coverage cannot be read", async () => {
    const res = await profileSessionHandler(
      loginRequest({ user: AARON }),
      baseDeps({
        getPinCoverageState: async () => {
          throw new PinStateUnavailableError(new Error("db down"));
        },
      }),
    );
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("set-cookie"), null);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.code, "PIN_STATE_UNAVAILABLE");
    assert.equal("token" in body, false);
  });

  it("returns 503 when PIN verification cannot read state", async () => {
    const res = await profileSessionHandler(
      loginRequest({ user: AARON, pin: "1234" }),
      baseDeps({
        verifyProfilePin: async () => {
          throw new PinStateUnavailableError();
        },
      }),
    );
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("set-cookie"), null);
  });

  it("records a failure per user and per client IP on a wrong PIN", async () => {
    const keys: string[] = [];
    const res = await profileSessionHandler(
      loginRequest({ user: AARON, pin: "0000" }, { "x-forwarded-for": "203.0.113.9" }),
      baseDeps({
        registerPinFailure: async (key) => {
          keys.push(key);
          return { failures: 1, lockedUntil: null };
        },
      }),
    );
    assert.equal(res.status, 401);
    assert.deepEqual(keys.sort(), [AARON, "ip:203.0.113.9"].sort());
  });

  it("blocks attempts while the client IP is locked out", async () => {
    let verifyCalled = false;
    const res = await profileSessionHandler(
      loginRequest({ user: AARON, pin: "1234" }, { "x-forwarded-for": "203.0.113.9" }),
      baseDeps({
        getPinAttemptRecord: async (key) =>
          key.startsWith("ip:")
            ? { failures: 10, lockedUntil: Date.now() + 60_000 }
            : { failures: 0, lockedUntil: null },
        verifyProfilePin: async () => {
          verifyCalled = true;
          return true;
        },
      }),
    );
    assert.equal(res.status, 429);
    assert.equal(verifyCalled, false);
  });

  it("still lets a correct PIN log in", async () => {
    const res = await profileSessionHandler(
      loginRequest({ user: AARON, pin: "2468" }),
      baseDeps({ verifyProfilePin: async () => true }),
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie") ?? "", /movie_watch_profile=[^;]+/);
  });
});

describe("security: session signing secret", () => {
  it("fails closed in production when SESSION_SIGNING_SECRET is unset", () => {
    const saved = {
      NODE_ENV: process.env.NODE_ENV,
      SESSION_SIGNING_SECRET: process.env.SESSION_SIGNING_SECRET,
      SESSION_SECRET: process.env.SESSION_SECRET,
    };
    try {
      process.env.NODE_ENV = "production";
      delete process.env.SESSION_SIGNING_SECRET;
      delete process.env.SESSION_SECRET;
      assert.throws(() => getSessionSigningSecret(), /SESSION_SIGNING_SECRET is not configured/);

      process.env.SESSION_SIGNING_SECRET = "a-strong-configured-secret";
      assert.equal(getSessionSigningSecret(), "a-strong-configured-secret");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

describe("security: diagnostics", () => {
  it("does not expose runtime, capabilities or logs without a session", async () => {
    const res = await diagnosticsHandler(
      new Request("http://localhost/api/diagnostics", { method: "GET" }),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal("runtime" in body, false);
    assert.equal("capabilities" in body, false);
    assert.equal("recentServerIssues" in body, false);
    assert.equal("environment" in body, false);
  });

  it("includes diagnostics details for an authenticated session", async () => {
    const res = await diagnosticsHandler(
      withSession("http://localhost/api/diagnostics", { method: "GET" }),
    );
    const body = (await res.json()) as Record<string, unknown>;
    assert.ok(Array.isArray(body.recentServerIssues));
  });
});
