import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearInMemoryState, mutateScope, readScope } from "./syncEngine.js";

describe("syncEngine resilience", () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;

  beforeEach(() => {
    clearInMemoryState();
  });

  afterEach(() => {
    clearInMemoryState();
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
  });

  it("retries transient 502 reads once and recovers without console.error", async () => {
    let fetchCalls = 0;
    let errorCalls = 0;

    console.error = () => {
      errorCalls += 1;
    };
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return new Response("Bad Gateway", { status: 502 });
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "m1",
              title: "Arrival",
              addedBy: "Aaron",
              watchedBy: [],
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          version: "v2",
          degraded: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const snapshot = await readScope("movies");
    assert.equal(fetchCalls, 2);
    assert.equal(errorCalls, 0);
    assert.equal(snapshot.degraded, false);
    assert.equal(snapshot.data.length, 1);
  });

  it("returns degraded snapshot on persistent 502 without console.error and avoids repeat warnings", async () => {
    let errorCalls = 0;
    let warnCalls = 0;

    console.error = () => {
      errorCalls += 1;
    };
    console.warn = () => {
      warnCalls += 1;
    };
    globalThis.fetch = (async () =>
      new Response("Bad Gateway", { status: 502 })) as typeof fetch;

    const first = await readScope("suggestions");
    const second = await readScope("suggestions");

    assert.equal(first.degraded, true);
    assert.equal(second.degraded, true);
    assert.deepEqual(first.data, []);
    assert.equal(errorCalls, 0);
    assert.equal(warnCalls, 1);
  });

  it("queues mutations locally without console.error when server responds 502", async () => {
    let errorCalls = 0;
    let warnCalls = 0;

    console.error = () => {
      errorCalls += 1;
    };
    console.warn = () => {
      warnCalls += 1;
    };
    globalThis.fetch = (async () =>
      new Response("Bad Gateway", { status: 502 })) as typeof fetch;

    const optimistic = [
      {
        id: "m1",
        title: "Arrival",
        addedBy: "Aaron" as const,
        watchedBy: [],
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const result = await mutateScope("movies", {
      op: "add_movie",
      payload: optimistic[0],
      optimisticData: optimistic,
    });

    assert.equal(result.degraded, true);
    assert.equal(result.data.length, 1);
    assert.equal(errorCalls, 0);
    assert.ok(warnCalls >= 1);
  });
});
