import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isValidPosterUrl,
  getCachedPosterUrlSync,
  cachePosterLocally,
  cacheWatchlistPosters,
  clearPosterCache,
  warmServiceWorkerMedia,
} from "./posterCache.ts";

describe("posterCache", () => {
  beforeEach(async () => {
    await clearPosterCache();
  });

  describe("isValidPosterUrl", () => {
    it("accepts valid https URLs", () => {
      assert.equal(isValidPosterUrl("https://m.media-amazon.com/poster.jpg"), true);
    });

    it("accepts valid http URLs", () => {
      assert.equal(isValidPosterUrl("http://example.com/poster.jpg"), true);
    });

    it("accepts data URLs", () => {
      assert.equal(isValidPosterUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), true);
    });

    it("accepts blob URLs", () => {
      assert.equal(isValidPosterUrl("blob:http://localhost:3000/1234-5678"), true);
    });

    it("accepts root-relative image paths", () => {
      assert.equal(isValidPosterUrl("/images/default-poster.jpg"), true);
    });

    it("rejects api endpoints and invalid strings", () => {
      assert.equal(isValidPosterUrl("/api/movies"), false);
      assert.equal(isValidPosterUrl("N/A"), false);
      assert.equal(isValidPosterUrl(""), false);
      assert.equal(isValidPosterUrl("   "), false);
      assert.equal(isValidPosterUrl(null), false);
      assert.equal(isValidPosterUrl(undefined), false);
    });
  });

  describe("cachePosterLocally", () => {
    it("returns null for invalid URLs", async () => {
      const result = await cachePosterLocally("invalid-url");
      assert.equal(result, null);
    });

    it("handles data URLs directly without fetching", async () => {
      const dataUrl = "data:image/png;base64,dummydata";
      const result = await cachePosterLocally(dataUrl);
      assert.equal(result, dataUrl);
      assert.equal(getCachedPosterUrlSync(dataUrl), dataUrl);
    });
  });

  describe("cacheWatchlistPosters", () => {
    it("handles empty or null movie arrays gracefully", async () => {
      await cacheWatchlistPosters([]);
      // Should not throw
      assert.ok(true);
    });

    it("extracts and queues posters for movies with custom posters and default posters", async () => {
      const mockMovies = [
        {
          id: "m1",
          title: "Inception",
          posterUrl: "https://m.media-amazon.com/inception.jpg",
        },
        {
          id: "m2",
          title: "Custom Movie",
          posterUrl: "https://m.media-amazon.com/old.jpg",
          customPosterUrl: "https://images.unsplash.com/custom.jpg",
        },
        {
          id: "m3",
          title: "Untitled Cat Fallback",
          posterUrl: null,
        },
      ];

      // Should run without throwing errors even in Node test environment
      await cacheWatchlistPosters(mockMovies);
      assert.ok(true);
    });
  });
});

describe("swMediaCache (merged)", () => {
describe("swMediaCache", () => {
  let originalWindow: any;
  let originalNavigator: any;

  beforeEach(() => {
    originalWindow = globalThis.window;
    originalNavigator = globalThis.navigator;
    // Set up mock window object so typeof window !== "undefined" passes
    (globalThis as any).window = globalThis;
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  });

  it("does nothing if navigator or serviceWorker is undefined", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: {},
      configurable: true,
      writable: true,
    });

    assert.doesNotThrow(() => {
      warmServiceWorkerMedia(["https://example.com/poster.jpg"]);
    });
  });

  it("filters out invalid, empty, or API URLs", () => {
    let postMessageCalled = false;
    let postedData: any = null;

    Object.defineProperty(globalThis, "navigator", {
      value: {
        serviceWorker: {
          controller: {
            postMessage: (data: any) => {
              postMessageCalled = true;
              postedData = data;
            },
          },
        },
      },
      configurable: true,
      writable: true,
    });

    warmServiceWorkerMedia([
      "https://example.com/poster1.jpg",
      "http://example.com/poster2.jpg",
      "/local-image.png",
      "/api/movies", // Should be filtered out
      "",
      null,
      undefined,
      "invalid-protocol://test",
    ]);

    assert.equal(postMessageCalled, true);
    assert.deepEqual(postedData, {
      type: "CACHE_URLS",
      urls: [
        "https://example.com/poster1.jpg",
        "http://example.com/poster2.jpg",
        "/local-image.png",
      ],
    });
  });

  it("registers listener on serviceWorker.ready if controller is not present", async () => {
    let postMessageCalled = false;
    let postedData: any = null;

    let readyResolver: (val: any) => void;
    const readyPromise = new Promise((resolve) => {
      readyResolver = resolve;
    });

    Object.defineProperty(globalThis, "navigator", {
      value: {
        serviceWorker: {
          controller: null,
          ready: readyPromise,
        },
      },
      configurable: true,
      writable: true,
    });

    warmServiceWorkerMedia(["https://example.com/poster.jpg"]);

    // Resolve serviceWorker.ready
    readyResolver!({
      active: {
        postMessage: (data: any) => {
          postMessageCalled = true;
          postedData = data;
        },
      },
    });

    await readyPromise;
    // Allow microtask ticks for .then handler
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(postMessageCalled, true);
    assert.deepEqual(postedData, {
      type: "CACHE_URLS",
      urls: ["https://example.com/poster.jpg"],
    });
  });
});
});
