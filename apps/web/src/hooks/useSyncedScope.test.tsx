import assert from "node:assert/strict";
import { selectVisibleMessages } from "./index";
/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSyncedScope } from "./index";
import { UserContext, type UserContextType } from "@/app/providers/UserProvider";
import { clearInMemoryState, readScope } from "@/services/state/syncEngine";

const serverMessages = [
  { id: "m1", author: "Aaron", content: "Movie tonight?", createdAt: "2026-10-30T20:00:00.000Z" },
  { id: "m2", author: "Electra", content: "Yes!", createdAt: "2026-10-30T20:01:00.000Z" },
];

// Same defaults as AppProviders: a 5-minute staleTime is what hid the bug.
const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  clearInMemoryState();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: serverMessages, version: "v2", degraded: false }), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  clearInMemoryState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("loads messages on first open instead of showing an empty list until the next poll", async () => {
  const { result } = renderHook(() => useSyncedScope("messages", { pollingInterval: 60_000 }), { wrapper });
  // Nothing saved yet: this is loading, not an empty inbox.
  expect(result.current.isLoading).toBe(true);
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.data).toHaveLength(2));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0][0])).toBe("/api/state/messages");
});

it("shows saved messages right away and still refreshes them on open", async () => {
  localStorage.setItem("movieList.scopeSnapshot.messages", JSON.stringify({ data: [serverMessages[0]], version: "v1", degraded: false }));
  const { result } = renderHook(() => useSyncedScope("messages", { pollingInterval: 60_000 }), { wrapper });
  expect(result.current.data).toHaveLength(1);
  await waitFor(() => expect(result.current.data).toHaveLength(2));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("retries transient 502 state reads once and recovers without console.error", async () => {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  let calls = 0;
  fetchMock.mockImplementation(async () => {
    calls += 1;
    if (calls === 1) {
      return new Response("Bad Gateway", { status: 502 });
    }
    return new Response(
      JSON.stringify({ data: serverMessages, version: "v2", degraded: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  const snapshot = await readScope("messages");
  expect(calls).toBe(2);
  expect(snapshot.degraded).toBe(false);
  expect(snapshot.data).toHaveLength(2);
  expect(errorSpy).not.toHaveBeenCalled();
});

it("degrades gracefully on persistent 502 without emitting console.error", async () => {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  fetchMock.mockImplementation(async () => new Response("Bad Gateway", { status: 502 }));

  const first = await readScope("movies");
  expect(first.degraded).toBe(true);
  expect(first.data).toEqual([]);
  expect(errorSpy).not.toHaveBeenCalled();
  expect(warnSpy).toHaveBeenCalledTimes(1);

  const second = await readScope("movies");
  expect(second.degraded).toBe(true);
  expect(errorSpy).not.toHaveBeenCalled();
  expect(warnSpy).toHaveBeenCalledTimes(1);
});

it("does not request /api/state/* until UserContext finishes loading and grants access", async () => {
  const baseUserContext: UserContextType = {
    hasAccess: false,
    pinProtectedUsers: [],
    usersMissingPins: [],
    isSessionLoading: true,
    currentUser: null,
    activeUsers: [],
    setCurrentUser: async () => false,
    logoutUser: async () => true,
    refreshSession: async () => {},
  };

  let currentCtx: UserContextType = { ...baseUserContext };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 5 * 60_000, retry: false } },
  });
  const ctxWrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <UserContext.Provider value={currentCtx}>{children}</UserContext.Provider>
    </QueryClientProvider>
  );

  const { result, rerender } = renderHook(
    () => useSyncedScope("messages", { pollingInterval: 60_000 }),
    { wrapper: ctxWrapper },
  );

  expect(result.current.isLoading).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();

  currentCtx = { ...baseUserContext, isSessionLoading: false, hasAccess: false };
  rerender();
  expect(result.current.isLoading).toBe(false);
  expect(result.current.error).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();

  currentCtx = {
    ...baseUserContext,
    isSessionLoading: false,
    hasAccess: true,
    currentUser: "Aaron",
    activeUsers: ["Aaron"],
  };
  rerender();
  await waitFor(() => expect(result.current.data).toHaveLength(2));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

describe("selectVisibleMessages (merged)", () => {
  const test = it;
test("an empty inbox stays empty instead of showing sample lines", () => {
  assert.deepEqual(selectVisibleMessages([]), []);
});

test("a missing snapshot stays empty while the request is still loading", () => {
  assert.deepEqual(selectVisibleMessages(undefined), []);
  assert.deepEqual(selectVisibleMessages(null), []);
});

test("server messages are shown unchanged", () => {
  const messages = [{ id: "1", content: "Tonight?" }];
  assert.deepEqual(selectVisibleMessages(messages), messages);
});
});
