import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, test } from "node:test";
import { spacing } from "../theme/tokens.ts";
import {
  buildCollectionSections,
  buildStremioDetailUrl,
  buildStremioSearchUrl,
  cn,
  compareCreatedAtAsc,
  compareCreatedAtDesc,
  compareStringsAlpha,
  copyTextToClipboard,
  getStoredSoundPreference,
  getStremioUrls,
  getWorkspaceCollectionState,
  hasFinePointer,
  hasHoverCapability,
  isChromaSpotlightEnabled,
  isSoundEnabled,
  layouts,
  loadFeatureFonts,
  normalizeImdbId,
  prefersReducedMotion,
  runWithViewTransition,
  scrollToWorkspaceSection,
  setSoundEnabled,
  subscribeMotionPreferences,
  subscribeSoundPreference,
  toStremioType,
} from "./browser.ts";

describe("dom.test.ts", () => {
describe("dom utilities", () => {
  let originalWindow: typeof globalThis.window;
  let originalDocument: typeof globalThis.document;
  let originalNavigator: typeof globalThis.navigator;

  beforeEach(() => {
    originalWindow = globalThis.window;
    originalDocument = globalThis.document;
    originalNavigator = globalThis.navigator;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: originalDocument,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  });

  const mockGlobal = (prop: "window" | "document" | "navigator", value: unknown) => {
    Object.defineProperty(globalThis, prop, {
      value,
      configurable: true,
      writable: true,
    });
  };

  describe("copyTextToClipboard", () => {
    test("uses navigator.clipboard.writeText when available", async () => {
      let writtenText = "";
      mockGlobal("navigator", {
        ...originalNavigator,
        clipboard: {
          writeText: async (val: string) => {
            writtenText = val;
          },
        },
      });

      await copyTextToClipboard("hello world");
      assert.strictEqual(writtenText, "hello world");
    });

    test("falls back to textarea execCommand when navigator.clipboard is unavailable", async () => {
      let execCommandCalled = false;
      let commandName = "";
      let appendedChild: HTMLElement | null = null;
      let removedChild: HTMLElement | null = null;
      let focused = false;
      let selected = false;

      const mockTextarea = {
        value: "",
        setAttribute: () => {},
        style: {},
        focus: () => {
          focused = true;
        },
        select: () => {
          selected = true;
        },
      } as unknown as HTMLTextAreaElement;

      mockGlobal("navigator", {});
      mockGlobal("document", {
        createElement: (tag: string) => {
          if (tag === "textarea") return mockTextarea;
          return {} as HTMLElement;
        },
        body: {
          appendChild: (child: HTMLElement) => {
            appendedChild = child;
          },
          removeChild: (child: HTMLElement) => {
            removedChild = child;
          },
        },
        execCommand: (cmd: string) => {
          execCommandCalled = true;
          commandName = cmd;
          return true;
        },
      });

      await copyTextToClipboard("fallback text");

      assert.strictEqual(mockTextarea.value, "fallback text");
      assert.strictEqual(focused, true);
      assert.strictEqual(selected, true);
      assert.strictEqual(execCommandCalled, true);
      assert.strictEqual(commandName, "copy");
      assert.strictEqual(appendedChild, mockTextarea as unknown as HTMLElement);
      assert.strictEqual(removedChild, mockTextarea as unknown as HTMLElement);
    });

    test("throws error when execCommand fails in fallback mode", async () => {
      const mockTextarea = {
        value: "",
        setAttribute: () => {},
        style: {},
        focus: () => {},
        select: () => {},
      } as unknown as HTMLTextAreaElement;

      mockGlobal("navigator", {});
      mockGlobal("document", {
        createElement: () => mockTextarea,
        body: {
          appendChild: () => {},
          removeChild: () => {},
        },
        execCommand: () => false,
      });

      await assert.rejects(
        async () => {
          await copyTextToClipboard("failed copy");
        },
        {
          name: "Error",
          message: "Clipboard unavailable",
        },
      );
    });
  });

  describe("media query helpers", () => {
    test("returns false when window is undefined", () => {
      mockGlobal("window", undefined);

      assert.strictEqual(prefersReducedMotion(), false);
      assert.strictEqual(hasHoverCapability(), false);
      assert.strictEqual(hasFinePointer(), false);
      assert.strictEqual(isChromaSpotlightEnabled(), false);
    });

    test("correctly evaluates matchMedia queries when window is defined", () => {
      const matchesMap: Record<string, boolean> = {
        "(prefers-reduced-motion: reduce)": false,
        "(hover: hover)": true,
        "(pointer: fine)": true,
      };

      mockGlobal("window", {
        matchMedia: (query: string) =>
          ({
            matches: matchesMap[query] ?? false,
          }) as MediaQueryList,
      });

      assert.strictEqual(prefersReducedMotion(), false);
      assert.strictEqual(hasHoverCapability(), true);
      assert.strictEqual(hasFinePointer(), true);
      assert.strictEqual(isChromaSpotlightEnabled(), true);

      // Change reduced motion to true
      matchesMap["(prefers-reduced-motion: reduce)"] = true;
      assert.strictEqual(prefersReducedMotion(), true);
      assert.strictEqual(isChromaSpotlightEnabled(), false);
    });

    test("subscribeMotionPreferences registers and unbinds event listeners", () => {
      const listeners: Record<string, Array<() => void>> = {
        motion: [],
        hover: [],
      };

      const createMq = (key: string) =>
        ({
          addEventListener: (_event: string, cb: () => void) => {
            listeners[key].push(cb);
          },
          removeEventListener: (_event: string, cb: () => void) => {
            listeners[key] = listeners[key].filter((l) => l !== cb);
          },
        }) as unknown as MediaQueryList;

      mockGlobal("window", {
        matchMedia: (query: string) => {
          if (query.includes("prefers-reduced-motion")) return createMq("motion");
          if (query.includes("hover")) return createMq("hover");
          return createMq("other");
        },
      });

      const onChange = () => {};
      const unsubscribe = subscribeMotionPreferences(onChange);

      assert.strictEqual(listeners.motion.length, 1);
      assert.strictEqual(listeners.hover.length, 1);
      assert.strictEqual(listeners.motion[0], onChange);
      assert.strictEqual(listeners.hover[0], onChange);

      unsubscribe();

      assert.strictEqual(listeners.motion.length, 0);
      assert.strictEqual(listeners.hover.length, 0);
    });

    test("subscribeMotionPreferences returns no-op when window is undefined", () => {
      mockGlobal("window", undefined);

      const unsubscribe = subscribeMotionPreferences(() => {});
      assert.doesNotThrow(() => unsubscribe());
    });
  });

  describe("sound preference helpers", () => {
    test("getStoredSoundPreference handles SSR and localStorage values", () => {
      mockGlobal("window", undefined);
      assert.strictEqual(getStoredSoundPreference(), null);

      const storage: Record<string, string> = {};
      mockGlobal("window", {
        localStorage: {
          getItem: (key: string) => storage[key] ?? null,
          setItem: (key: string, val: string) => {
            storage[key] = val;
          },
        },
      });

      assert.strictEqual(getStoredSoundPreference(), null);

      storage["uiSoundsEnabled"] = "true";
      assert.strictEqual(getStoredSoundPreference(), true);

      storage["uiSoundsEnabled"] = "false";
      assert.strictEqual(getStoredSoundPreference(), false);

      storage["uiSoundsEnabled"] = "other";
      assert.strictEqual(getStoredSoundPreference(), null);
    });

    test("getStoredSoundPreference returns null on localStorage error", () => {
      mockGlobal("window", {
        localStorage: {
          getItem: () => {
            throw new Error("SecurityError");
          },
        },
      });

      assert.strictEqual(getStoredSoundPreference(), null);
    });

    test("isSoundEnabled respects explicit preference and falls back to reduced motion check", () => {
      const storage: Record<string, string> = {};
      let reducedMotionMatch = false;

      mockGlobal("window", {
        localStorage: {
          getItem: (key: string) => storage[key] ?? null,
          setItem: (key: string, val: string) => {
            storage[key] = val;
          },
        },
        matchMedia: (query: string) =>
          ({
            matches: query.includes("prefers-reduced-motion") ? reducedMotionMatch : false,
          }) as MediaQueryList,
      });

      // No stored preference, reduced motion false -> true
      assert.strictEqual(isSoundEnabled(), true);

      // No stored preference, reduced motion true -> false
      reducedMotionMatch = true;
      assert.strictEqual(isSoundEnabled(), false);

      // Explicit stored true overrides reduced motion true
      storage["uiSoundsEnabled"] = "true";
      assert.strictEqual(isSoundEnabled(), true);

      // Explicit stored false overrides reduced motion false
      reducedMotionMatch = false;
      storage["uiSoundsEnabled"] = "false";
      assert.strictEqual(isSoundEnabled(), false);
    });

    test("setSoundEnabled and subscribeSoundPreference update localStorage and notify listeners", () => {
      const storage: Record<string, string> = {};
      mockGlobal("window", {
        localStorage: {
          getItem: (key: string) => storage[key] ?? null,
          setItem: (key: string, val: string) => {
            storage[key] = val;
          },
        },
      });

      let callCount = 0;
      const listener = () => {
        callCount++;
      };

      const unsubscribe = subscribeSoundPreference(listener);

      setSoundEnabled(true);
      assert.strictEqual(storage["uiSoundsEnabled"], "true");
      assert.strictEqual(callCount, 1);

      setSoundEnabled(false);
      assert.strictEqual(storage["uiSoundsEnabled"], "false");
      assert.strictEqual(callCount, 2);

      unsubscribe();
      setSoundEnabled(true);
      assert.strictEqual(callCount, 2);
    });

    test("setSoundEnabled handles SSR gracefully", () => {
      mockGlobal("window", undefined);
      assert.doesNotThrow(() => {
        setSoundEnabled(true);
      });
    });

    test("setSoundEnabled ignores quota/privacy mode errors", () => {
      mockGlobal("window", {
        localStorage: {
          setItem: () => {
            throw new Error("QuotaExceededError");
          },
        },
      });

      assert.doesNotThrow(() => {
        setSoundEnabled(true);
      });
    });
  });

  describe("scrollToWorkspaceSection", () => {
    test("returns false when document is undefined or section not found", () => {
      mockGlobal("document", undefined);
      assert.strictEqual(scrollToWorkspaceSection("test"), false);

      mockGlobal("document", {
        getElementById: () => null,
      });
      assert.strictEqual(scrollToWorkspaceSection("test"), false);
    });

    test("scrolls section with smooth/auto behavior depending on motion preference and sets tabindex/focus", () => {
      let scrollIntoViewOptions: ScrollIntoViewOptions | undefined;
      let attributes: Record<string, string> = {};
      let focused = false;

      const sectionEl = {
        scrollIntoView: (opts: ScrollIntoViewOptions) => {
          scrollIntoViewOptions = opts;
        },
        hasAttribute: (attr: string) => attr in attributes,
        setAttribute: (attr: string, val: string) => {
          attributes[attr] = val;
        },
        focus: () => {
          focused = true;
        },
      };

      let reducedMotion = false;
      let rafCallback: FrameRequestCallback | null = null;

      mockGlobal("document", {
        getElementById: (id: string) => (id === "target-section" ? sectionEl : null),
      });

      mockGlobal("window", {
        matchMedia: (query: string) =>
          ({
            matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
          }) as MediaQueryList,
        requestAnimationFrame: (cb: FrameRequestCallback) => {
          rafCallback = cb;
          return 1;
        },
      });

      const result = scrollToWorkspaceSection("target-section");
      assert.strictEqual(result, true);
      assert.strictEqual(scrollIntoViewOptions?.behavior, "smooth");
      assert.strictEqual(attributes["tabindex"], "-1");

      assert.notStrictEqual(rafCallback, null);
      if (rafCallback) (rafCallback as FrameRequestCallback)(0);
      assert.strictEqual(focused, true);

      reducedMotion = true;
      attributes = { tabindex: "-1" };
      scrollToWorkspaceSection("target-section");
      assert.strictEqual(scrollIntoViewOptions?.behavior, "auto");
    });
  });

  describe("loadFeatureFonts", () => {
    test("resolves false when document is undefined", async () => {
      mockGlobal("document", undefined);
      const result = await loadFeatureFonts();
      assert.strictEqual(result, false);
    });

    test("resolves true immediately if stylesheet already exists", async () => {
      mockGlobal("document", {
        getElementById: (id: string) =>
          id === "electron-feature-fonts" ? ({} as HTMLElement) : null,
      });

      const result = await loadFeatureFonts();
      assert.strictEqual(result, true);
    });

    test("creates link element, appends to head, and resolves true on load", async () => {
      let createdLink: (HTMLLinkElement & { onload?: () => void; onerror?: () => void }) | null = null;
      let appendedLink: HTMLElement | null = null;

      mockGlobal("document", {
        getElementById: () => null,
        createElement: (tag: string) => {
          if (tag === "link") {
            createdLink = {} as unknown as HTMLLinkElement;
            return createdLink;
          }
          return {} as HTMLElement;
        },
        head: {
          appendChild: (child: HTMLElement) => {
            appendedLink = child;
          },
        },
      });

      const promise = loadFeatureFonts();
      assert.strictEqual(createdLink!.id, "electron-feature-fonts");
      assert.strictEqual(createdLink!.rel, "stylesheet");
      assert.strictEqual(appendedLink, createdLink as unknown as HTMLElement);

      createdLink!.onload?.();
      const result = await promise;
      assert.strictEqual(result, true);
    });

    test("resolves false on link error", async () => {
      let createdLink: (HTMLLinkElement & { onload?: () => void; onerror?: () => void }) | null = null;

      mockGlobal("document", {
        getElementById: () => null,
        createElement: () => {
          createdLink = {} as unknown as HTMLLinkElement;
          return createdLink;
        },
        head: {
          appendChild: () => {},
        },
      });

      const promise = loadFeatureFonts();

      createdLink!.onerror?.();
      const result = await promise;
      assert.strictEqual(result, false);
    });
  });

  describe("runWithViewTransition", () => {
    test("runs callback directly if document is undefined or skip is true", () => {
      mockGlobal("document", undefined);

      let called = false;
      runWithViewTransition(() => {
        called = true;
      });
      assert.strictEqual(called, true);

      mockGlobal("document", {});
      called = false;
      runWithViewTransition(() => {
        called = true;
      }, true);
      assert.strictEqual(called, true);
    });

    test("uses startViewTransition when available and reduced motion is false", () => {
      let transitionCallbackRan = false;
      let startViewTransitionCalled = false;

      mockGlobal("document", {
        startViewTransition: (cb: () => void) => {
          startViewTransitionCalled = true;
          cb();
        },
      });

      mockGlobal("window", {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
      });

      runWithViewTransition(() => {
        transitionCallbackRan = true;
      });

      assert.strictEqual(startViewTransitionCalled, true);
      assert.strictEqual(transitionCallbackRan, true);
    });

    test("falls back to running callback directly when reduced motion is true or startViewTransition unavailable", () => {
      let called = false;

      mockGlobal("document", {
        startViewTransition: () => {},
      });

      mockGlobal("window", {
        matchMedia: () => ({ matches: true }) as MediaQueryList,
      });

      runWithViewTransition(() => {
        called = true;
      });
      assert.strictEqual(called, true);

      called = false;
      mockGlobal("document", {});
      mockGlobal("window", {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
      });

      runWithViewTransition(() => {
        called = true;
      });
      assert.strictEqual(called, true);
    });
  });
});
});

describe("layouts.test.ts", () => {
describe("layouts utilities", () => {
  describe("cn", () => {
    it("merges class names correctly with clsx and twMerge", () => {
      assert.strictEqual(
        cn("px-2 py-1", "bg-red-500", { "text-white": true, hidden: false }),
        "px-2 py-1 bg-red-500 text-white",
      );
      assert.strictEqual(cn("p-4", "p-2"), "p-2");
    });
  });

  describe("layouts style generators", () => {
    it("centeredContainer returns default style object", () => {
      assert.deepStrictEqual(layouts.centeredContainer, {
        maxWidth: "1200px",
        margin: "0 auto",
        padding: `0 ${spacing.md}`,
      });
    });

    it("grid generates expected grid layout styles with defaults and custom parameters", () => {
      assert.deepStrictEqual(layouts.grid(), {
        display: "grid",
        gridTemplateColumns: "repeat(1, 1fr)",
        gap: spacing.md,
      });
      assert.deepStrictEqual(layouts.grid(3, "16px"), {
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: "16px",
      });
    });

    it("stack generates column flex styles with defaults and custom gap", () => {
      assert.deepStrictEqual(layouts.stack(), {
        display: "flex",
        flexDirection: "column",
        gap: spacing.md,
      });
      assert.deepStrictEqual(layouts.stack("20px"), {
        display: "flex",
        flexDirection: "column",
        gap: "20px",
      });
    });

    it("inlineStack generates centered inline flex styles", () => {
      assert.deepStrictEqual(layouts.inlineStack(), {
        display: "flex",
        alignItems: "center",
        gap: spacing.md,
      });
      assert.deepStrictEqual(layouts.inlineStack("8px"), {
        display: "flex",
        alignItems: "center",
        gap: "8px",
      });
    });

    it("flexRow generates row flex layout with custom alignment and justification", () => {
      assert.deepStrictEqual(layouts.flexRow(), {
        display: "flex",
        flexDirection: "row",
        justifyContent: "flex-start",
        alignItems: "center",
        gap: spacing.md,
      });
      assert.deepStrictEqual(layouts.flexRow("center", "flex-end", "12px"), {
        display: "flex",
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "flex-end",
        gap: "12px",
      });
    });

    it("flexColumn generates column flex layout with custom alignment and justification", () => {
      assert.deepStrictEqual(layouts.flexColumn(), {
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-start",
        alignItems: "stretch",
        gap: spacing.md,
      });
      assert.deepStrictEqual(
        layouts.flexColumn("space-between", "center", "10px"),
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
        },
      );
    });

    it("spaceBetween generates flex layout with space-between positioning", () => {
      assert.deepStrictEqual(layouts.spaceBetween(), {
        display: "flex",
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        gap: spacing.md,
      });
      assert.deepStrictEqual(layouts.spaceBetween("column", "15px"), {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        alignItems: "stretch",
        gap: "15px",
      });
    });
  });

  describe("getWorkspaceCollectionState", () => {
    it("returns 'content' if items or suggestions count > 0", () => {
      assert.strictEqual(
        getWorkspaceCollectionState({
          itemCount: 1,
          suggestionCount: 0,
          isLoadingItems: false,
          isLoadingSuggestions: false,
        }),
        "content",
      );
      assert.strictEqual(
        getWorkspaceCollectionState({
          itemCount: 0,
          suggestionCount: 2,
          isLoadingItems: true,
          isLoadingSuggestions: false,
        }),
        "content",
      );
    });

    it("returns 'loading' if item or suggestion loading state is true when count is 0", () => {
      assert.strictEqual(
        getWorkspaceCollectionState({
          itemCount: 0,
          suggestionCount: 0,
          isLoadingItems: true,
          isLoadingSuggestions: false,
        }),
        "loading",
      );
      assert.strictEqual(
        getWorkspaceCollectionState({
          itemCount: 0,
          suggestionCount: 0,
          isLoadingItems: false,
          isLoadingSuggestions: true,
        }),
        "loading",
      );
    });

    it("returns 'empty' if counts are 0 and loading is false", () => {
      assert.strictEqual(
        getWorkspaceCollectionState({
          itemCount: 0,
          suggestionCount: 0,
          isLoadingItems: false,
          isLoadingSuggestions: false,
        }),
        "empty",
      );
    });
  });

  describe("sorting functions", () => {
    it("compareCreatedAtDesc sorts items descending by createdAt", () => {
      const itemA = { createdAt: "2023-01-01T00:00:00.000Z" };
      const itemB = { createdAt: "2023-06-01T00:00:00.000Z" };
      assert.ok(compareCreatedAtDesc(itemA, itemB) > 0);
      assert.ok(compareCreatedAtDesc(itemB, itemA) < 0);
      assert.strictEqual(compareCreatedAtDesc(itemA, itemA), 0);
    });

    it("compareCreatedAtAsc sorts items ascending by createdAt", () => {
      const itemA = { createdAt: "2023-01-01T00:00:00.000Z" };
      const itemB = { createdAt: "2023-06-01T00:00:00.000Z" };
      assert.ok(compareCreatedAtAsc(itemA, itemB) < 0);
      assert.ok(compareCreatedAtAsc(itemB, itemA) > 0);
      assert.strictEqual(compareCreatedAtAsc(itemA, itemA), 0);
    });

    it("compareStringsAlpha performs case-insensitive locale string comparison", () => {
      assert.ok(compareStringsAlpha("apple", "banana") < 0);
      assert.ok(compareStringsAlpha("banana", "apple") > 0);
      assert.strictEqual(compareStringsAlpha("Apple", "apple"), 0);
    });
  });

  describe("buildCollectionSections", () => {
    it("partitions items into queue and completed sections according to isCompleted predicate", () => {
      const items = [
        { id: 1, done: false },
        { id: 2, done: true },
        { id: 3, done: false },
        { id: 4, done: true },
      ];
      const suggestions = [{ id: 10, title: "Suggested" }];

      const result = buildCollectionSections(
        items,
        suggestions,
        (item) => item.done,
      );

      assert.deepStrictEqual(result.suggestions, suggestions);
      assert.deepStrictEqual(result.queue, [
        { id: 1, done: false },
        { id: 3, done: false },
      ]);
      assert.deepStrictEqual(result.completed, [
        { id: 2, done: true },
        { id: 4, done: true },
      ]);
    });

    it("defaults suggestions to empty array if omitted", () => {
      const items = [{ id: 1, done: false }];
      const result = buildCollectionSections(
        items,
        undefined,
        (item) => item.done,
      );

      assert.deepStrictEqual(result.suggestions, []);
      assert.deepStrictEqual(result.queue, [{ id: 1, done: false }]);
      assert.deepStrictEqual(result.completed, []);
    });

    it("handles empty items array", () => {
      const result = buildCollectionSections([], ["sug1"], () => false);

      assert.deepStrictEqual(result.suggestions, ["sug1"]);
      assert.deepStrictEqual(result.queue, []);
      assert.deepStrictEqual(result.completed, []);
    });

    it("places all items into completed when predicate returns true for all", () => {
      const items = [
        { id: 1, done: true },
        { id: 2, done: true },
      ];
      const result = buildCollectionSections(items, [], (item) => item.done);

      assert.deepStrictEqual(result.queue, []);
      assert.deepStrictEqual(result.completed, items);
    });

    it("places all items into queue when predicate returns false for all", () => {
      const items = [
        { id: 1, done: false },
        { id: 2, done: false },
      ];
      const result = buildCollectionSections(items, [], (item) => item.done);

      assert.deepStrictEqual(result.queue, items);
      assert.deepStrictEqual(result.completed, []);
    });

    it("preserves relative item order within queue and completed arrays", () => {
      const items = [
        { id: 10, done: false },
        { id: 20, done: true },
        { id: 30, done: false },
        { id: 40, done: true },
        { id: 50, done: false },
      ];

      const result = buildCollectionSections(items, [], (item) => item.done);

      assert.deepStrictEqual(
        result.queue.map((i) => i.id),
        [10, 30, 50],
      );
      assert.deepStrictEqual(
        result.completed.map((i) => i.id),
        [20, 40],
      );
    });
  });
});
});

describe("stremio.test.ts", () => {
describe("stremio utilities", () => {
  describe("buildStremioSearchUrl", () => {
    it("returns the Stremio app root for an empty or whitespace query", () => {
      assert.strictEqual(buildStremioSearchUrl(""), "stremio:///");
      assert.strictEqual(buildStremioSearchUrl("   "), "stremio:///");
    });

    it("uses the three-slash search route with an encoded query", () => {
      assert.strictEqual(buildStremioSearchUrl("Inception"), "stremio:///search?search=Inception");
      assert.strictEqual(buildStremioSearchUrl("  Breaking Bad  "), "stremio:///search?search=Breaking%20Bad");
      assert.strictEqual(
        buildStremioSearchUrl("Spider-Man: Into the Spider-Verse & More"),
        "stremio:///search?search=Spider-Man%3A%20Into%20the%20Spider-Verse%20%26%20More",
      );
      assert.strictEqual(buildStremioSearchUrl("   Amélie 🎬   "), "stremio:///search?search=Am%C3%A9lie%20%F0%9F%8E%AC");
    });
  });

  describe("normalizeImdbId", () => {
    it("accepts only real IMDb title ids", () => {
      assert.strictEqual(normalizeImdbId(" tt0133093 "), "tt0133093");
      assert.strictEqual(normalizeImdbId("TT15239678"), "tt15239678");
      for (const bad of [undefined, null, "", "   ", "tv-123", "0133093", "tt", "N/A"]) {
        assert.strictEqual(normalizeImdbId(bad), null, String(bad));
      }
    });
  });

  describe("toStremioType", () => {
    it("maps every TV spelling to series and everything else to movie", () => {
      for (const value of ["series", "tv", "TV", "show", "tvshow", "TV Series", "tv-series"]) {
        assert.strictEqual(toStremioType(value), "series", value);
      }
      for (const value of [undefined, "", "movie", "documentary", "youtube"]) {
        assert.strictEqual(toStremioType(value), "movie", String(value));
      }
      assert.strictEqual(toStremioType(undefined, "TV Series"), "series");
    });
  });

  describe("buildStremioDetailUrl", () => {
    it("returns null without a valid IMDb id", () => {
      assert.strictEqual(buildStremioDetailUrl("movie"), null);
      assert.strictEqual(buildStremioDetailUrl("movie", null), null);
      assert.strictEqual(buildStremioDetailUrl("series", "   "), null);
      assert.strictEqual(buildStremioDetailUrl("series", "tv-82"), null);
    });

    it("opens a movie's streams and a series' episode list, with three slashes", () => {
      assert.strictEqual(buildStremioDetailUrl("movie", "tt1375666"), "stremio:///detail/movie/tt1375666/tt1375666");
      assert.strictEqual(buildStremioDetailUrl("series", "  tt0903747  "), "stremio:///detail/series/tt0903747");
    });
  });

  describe("getStremioUrls", () => {
    it("opens the title directly when an IMDb id is known", () => {
      assert.deepStrictEqual(getStremioUrls("Inception", "movie", "tt1375666"), {
        detailUrl: "stremio:///detail/movie/tt1375666/tt1375666",
        searchUrl: "stremio:///search?search=Inception",
        appUrl: "stremio:///detail/movie/tt1375666/tt1375666",
        hasDirectImdbMatch: true,
      });
      assert.deepStrictEqual(getStremioUrls({ title: "Stranger Things", mediaType: "series", imdbId: "tt4574334" }), {
        detailUrl: "stremio:///detail/series/tt4574334",
        searchUrl: "stremio:///search?search=Stranger%20Things",
        appUrl: "stremio:///detail/series/tt4574334",
        hasDirectImdbMatch: true,
      });
    });

    it("falls back to search when there is no IMDb id", () => {
      assert.deepStrictEqual(getStremioUrls("Inception"), {
        detailUrl: null,
        searchUrl: "stremio:///search?search=Inception",
        appUrl: "stremio:///search?search=Inception",
        hasDirectImdbMatch: false,
      });
      assert.strictEqual(getStremioUrls({ title: "Unknown Show", type: "series" }).appUrl, "stremio:///search?search=Unknown%20Show");
      assert.strictEqual(getStremioUrls({ title: "Some Show", type: "series", imdbID: "tv-12" }).appUrl, "stremio:///search?search=Some%20Show");
      assert.strictEqual(getStremioUrls("").appUrl, "stremio:///");
    });

    it("reads the type from mediaType, type, or a TV category", () => {
      assert.strictEqual(getStremioUrls({ title: "A", mediaType: "series", type: "movie", imdbID: "tt1234567" }).appUrl, "stremio:///detail/series/tt1234567");
      assert.strictEqual(getStremioUrls({ title: "B", type: "tv", imdbID: "tt1234567" }).appUrl, "stremio:///detail/series/tt1234567");
      assert.strictEqual(getStremioUrls({ title: "C", category: "TV Series", imdbID: "tt1234567" }).appUrl, "stremio:///detail/series/tt1234567");
      assert.strictEqual(getStremioUrls({ title: "D", mediaType: "documentary", imdbID: "tt9999999" }).appUrl, "stremio:///detail/movie/tt9999999/tt9999999");
      assert.strictEqual(getStremioUrls({ title: "E", imdbID: "tt1111111", imdbId: "tt2222222" }).detailUrl, "stremio:///detail/movie/tt1111111/tt1111111");
    });
  });
  describe("TV autoplay", () => {
    it("adds autoPlay=true to movie links on TV only", () => {
      assert.strictEqual(buildStremioDetailUrl("movie", "tt0133093", { isTv: true }), "stremio:///detail/movie/tt0133093/tt0133093?autoPlay=true");
      assert.strictEqual(buildStremioDetailUrl("movie", "tt0133093", { isTv: false }), "stremio:///detail/movie/tt0133093/tt0133093");
      assert.strictEqual(buildStremioDetailUrl("movie", "tt0133093"), "stremio:///detail/movie/tt0133093/tt0133093");
    });

    it("leaves series links and the search fallback alone on TV", () => {
      assert.strictEqual(buildStremioDetailUrl("series", "tt0903747", { isTv: true }), "stremio:///detail/series/tt0903747");
      const tv = getStremioUrls({ title: "Inception", imdbID: "tt1375666" }, "movie", undefined, { isTv: true });
      assert.strictEqual(tv.appUrl, "stremio:///detail/movie/tt1375666/tt1375666?autoPlay=true");
      assert.strictEqual(tv.searchUrl, "stremio:///search?search=Inception");
      const noId = getStremioUrls({ title: "Unknown" }, "movie", undefined, { isTv: true });
      assert.strictEqual(noId.appUrl, "stremio:///search?search=Unknown");
      assert.strictEqual(getStremioUrls({ title: "BB", type: "series", imdbID: "tt0903747" }, "movie", undefined, { isTv: true }).appUrl, "stremio:///detail/series/tt0903747");
    });
  });
});
});
