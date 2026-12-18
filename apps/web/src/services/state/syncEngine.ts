import { deepClone } from "../../utils/core.js";
import { getDefaultScopeData } from "./normalizers.js";
import { isMockMode } from "./mocks.js";
import { getStoredSessionToken, notifySessionInvalid } from "./session.js";
import {
  SYNC_WARNING_CLIENT_NETWORK,
  SYNC_WARNING_OUTBOX,
  clearOutbox,
  clearStorageMemoryState,
  getMockState,
  getOutboxStatusSummary,
  readOptimisticSnapshot,
  readOutbox,
  readSnapshot,
  setMockState,
  writeOutbox,
  writeSnapshot,
} from "./storage.js";
import {
  StateClientError,
  type ConflictResponse,
  type MutationResponse,
  type OutboxStatusSummary,
  type ScopeOutbox,
  type ScopeSnapshot,
  type StateEnvelope,
  type StateScope,
  type StateScopeDataMap,
  type StoredSnapshot,
} from "./types.js";

const replayLocks = new Map<StateScope, Promise<ScopeSnapshot<unknown>>>();

/**
 * Scopes that returned a network error on the last read (server unreachable).
 * Tracked so flushPendingSync can clear stale degraded warnings even when no
 * mutations are queued — without requiring the hook's 15-second poll to fire.
 */
const degradedReadScopes = new Set<StateScope>();

export const clearInMemoryState = (): void => {
  clearStorageMemoryState();
  replayLocks.clear();
  degradedReadScopes.clear();
};

const buildStateUrl = (scope: StateScope, mutate: boolean = false): string =>
  mutate ? `/api/state/${scope}/mutate` : `/api/state/${scope}`;

const parseJsonResponse = async <T>(response: Response): Promise<T> => {
  try {
    return (await response.json()) as T;
  } catch {
    throw new StateClientError(
      "Invalid JSON response.",
      response.status,
      "server",
    );
  }
};

const STATE_READ_TIMEOUT_MS = 10_000;
const STATE_MUTATION_TIMEOUT_MS = 12_000;
const STATE_RETRY_DELAY_MS = 400;

const waitMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const isJsonResponse = (response: Response): boolean => {
  const contentType = response.headers?.get?.("content-type") ?? "";
  return !contentType || contentType.toLowerCase().includes("json");
};

const isTransientStatus = (status: number): boolean =>
  status === 502 || status === 503 || status === 504;

const isClientOnline = (): boolean =>
  typeof navigator === "undefined" || navigator.onLine !== false;

const fetchWithTimeout = async (
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> => {
  if (typeof AbortController === "undefined") {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
};

const fetchStateFromServer = async <TScope extends StateScope>(
  scope: TScope,
  snapshot?: StoredSnapshot<StateScopeDataMap[TScope]> | null,
): Promise<Response> => {
  const requestOnce = () => {
    const headers = new Headers();
    if (snapshot?.version && !snapshot.degraded && !snapshot.warning) {
      headers.set("If-None-Match", `"${snapshot.version}"`);
    }
    const sessionToken = getStoredSessionToken();
    if (sessionToken) {
      headers.set("Authorization", `Bearer ${sessionToken}`);
    }

    return fetchWithTimeout(
      buildStateUrl(scope),
      {
        method: "GET",
        headers,
        credentials: "include",
        cache: "no-store",
      },
      STATE_READ_TIMEOUT_MS,
    );
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await requestOnce();
    } catch (error) {
      const isAbort =
        error instanceof DOMException
          ? error.name === "AbortError"
          : error instanceof Error && error.name === "AbortError";
      if (attempt === 0 && !isAbort && isClientOnline()) {
        await waitMs(STATE_RETRY_DELAY_MS);
        continue;
      }
      throw error;
    }

    const shouldRetry =
      attempt === 0 &&
      isClientOnline() &&
      (isTransientStatus(response.status) ||
        (response.ok &&
          response.status !== 204 &&
          response.status !== 304 &&
          !isJsonResponse(response)));

    if (shouldRetry) {
      await waitMs(STATE_RETRY_DELAY_MS);
      continue;
    }

    return response;
  }

  return requestOnce();
};

const postMutation = async <TScope extends StateScope>(
  scope: TScope,
  body: {
    baseVersion: string;
    op: string;
    payload: unknown;
  },
): Promise<Response> => {
  const sessionToken = getStoredSessionToken();
  return fetchWithTimeout(
    buildStateUrl(scope, true),
    {
      method: "POST",
      headers: sessionToken
        ? {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionToken}`,
          }
        : {
            "Content-Type": "application/json",
          },
      credentials: "include",
      cache: "no-store",
      body: JSON.stringify(body),
    },
    STATE_MUTATION_TIMEOUT_MS,
  );
};

const queueMutation = <TScope extends StateScope>(
  scope: TScope,
  op: string,
  payload: unknown,
  optimisticData: StateScopeDataMap[TScope],
  currentVersion: string,
): ScopeSnapshot<StateScopeDataMap[TScope]> => {
  const existing = readOutbox(scope);
  const storedSnapshot = readSnapshot(scope);
  const nextOutbox: ScopeOutbox = {
    scope,
    pendingOps: [...(existing?.pendingOps ?? []), { op, payload }],
    lastKnownVersion: existing?.lastKnownVersion || currentVersion,
    degradedSince: existing?.degradedSince || new Date().toISOString(),
    blocked: false,
  };

  writeOutbox(scope, nextOutbox);
  writeSnapshot(scope, {
    data: optimisticData,
    version: nextOutbox.lastKnownVersion,
    degraded: true,
    warning: storedSnapshot?.warning ?? SYNC_WARNING_OUTBOX,
  });

  return {
    data: optimisticData,
    version: nextOutbox.lastKnownVersion,
    degraded: true,
    blocked: false,
    warning: storedSnapshot?.warning ?? SYNC_WARNING_OUTBOX,
  };
};

const replayOutbox = async <TScope extends StateScope>(
  scope: TScope,
  base: StateEnvelope<StateScopeDataMap[TScope]>,
): Promise<ScopeSnapshot<StateScopeDataMap[TScope]>> => {
  const existingLock = replayLocks.get(scope);
  if (existingLock) {
    return (await existingLock) as ScopeSnapshot<StateScopeDataMap[TScope]>;
  }

  const promise = (async () => {
    const storedSnapshot = readSnapshot(scope);
    const optimisticSnapshot = readOptimisticSnapshot(scope);
    let outbox = readOutbox(scope);
    if (!outbox || outbox.pendingOps.length === 0 || outbox.blocked) {
      return optimisticSnapshot;
    }

    let latestVersion = base.version;
    let latestData = base.data;

    while (outbox.pendingOps.length > 0) {
      const [nextOp, ...remaining] = outbox.pendingOps;

      try {
        const response = await postMutation(scope, {
          baseVersion: latestVersion,
          op: nextOp.op,
          payload: nextOp.payload,
        });

        if (response.status === 401 || response.status === 403) {
          notifySessionInvalid();
          writeOutbox(scope, {
            ...outbox,
            blocked: true,
            pendingOps: [nextOp, ...remaining],
          });
          return {
            data: storedSnapshot?.data ?? optimisticSnapshot.data,
            version: latestVersion,
            degraded: true,
            blocked: true,
            warning: storedSnapshot?.warning ?? optimisticSnapshot.warning,
          };
        }

        if (response.status === 409) {
          let conflictVersion = latestVersion;
          let conflictData = latestData;
          try {
            const conflict =
              await parseJsonResponse<ConflictResponse>(response);
            conflictVersion = conflict.currentVersion;
            conflictData = conflict.currentData as StateScopeDataMap[TScope];
          } catch {
            writeOutbox(scope, {
              ...outbox,
              blocked: true,
              pendingOps: [nextOp, ...remaining],
              lastKnownVersion: latestVersion,
            });
            return {
              data: storedSnapshot?.data ?? optimisticSnapshot.data,
              version: latestVersion,
              degraded: true,
              blocked: true,
              warning: storedSnapshot?.warning ?? optimisticSnapshot.warning,
            };
          }
          latestVersion = conflictVersion;
          latestData = conflictData;
          outbox = {
            ...outbox,
            pendingOps: remaining,
            lastKnownVersion: latestVersion,
          };
          if (remaining.length > 0) {
            writeOutbox(scope, outbox);
          }
          continue;
        }

        if (!response.ok) {
          const updatedFailures = (nextOp.consecutiveFailures ?? 0) + 1;
          const MAX_CONSECUTIVE_FAILURES = 3;
          if (updatedFailures >= MAX_CONSECUTIVE_FAILURES) {
            const blockedOutbox = {
              ...outbox,
              blocked: true,
              pendingOps: [
                { ...nextOp, consecutiveFailures: updatedFailures },
                ...remaining,
              ],
            };
            writeOutbox(scope, blockedOutbox);
            return {
              data: storedSnapshot?.data ?? optimisticSnapshot.data,
              version: latestVersion,
              degraded: true,
              blocked: true,
              warning:
                "A change could not be saved after multiple attempts. Refresh to retry.",
            };
          }
          writeOutbox(scope, {
            ...outbox,
            pendingOps: [
              { ...nextOp, consecutiveFailures: updatedFailures },
              ...remaining,
            ],
          });
          return {
            data: storedSnapshot?.data ?? optimisticSnapshot.data,
            version: latestVersion,
            degraded: true,
            blocked: false,
            warning: storedSnapshot?.warning ?? optimisticSnapshot.warning,
          };
        }

        const parsed =
          await parseJsonResponse<MutationResponse<StateScopeDataMap[TScope]>>(
            response,
          );
        latestVersion = parsed.version;
        latestData = parsed.data;
        outbox = {
          ...outbox,
          pendingOps: remaining,
          lastKnownVersion: latestVersion,
        };

        if (remaining.length > 0) {
          writeOutbox(scope, outbox);
        }
      } catch {
        return {
          data: storedSnapshot?.data ?? optimisticSnapshot.data,
          version: latestVersion,
          degraded: true,
          blocked: false,
          warning: storedSnapshot?.warning ?? optimisticSnapshot.warning,
        };
      }
    }

    clearOutbox(scope);
    writeSnapshot(scope, {
      data: latestData,
      version: latestVersion,
      degraded: false,
    });

    return {
      data: latestData,
      version: latestVersion,
      degraded: false,
      blocked: false,
      warning: undefined,
    };
  })();

  replayLocks.set(scope, promise as Promise<ScopeSnapshot<unknown>>);

  try {
    return await promise;
  } finally {
    replayLocks.delete(scope);
  }
};

export const readScope = async <TScope extends StateScope>(
  scope: TScope,
): Promise<ScopeSnapshot<StateScopeDataMap[TScope]>> => {
  if (isMockMode()) {
    return {
      data: getMockState(scope),
      version: "mock-version",
      degraded: false,
      blocked: false,
      warning: undefined,
    };
  }

  const outbox = readOutbox(scope);
  if (outbox?.blocked) {
    return readOptimisticSnapshot(scope);
  }

  const stored = readSnapshot(scope);

  try {
    const response = await fetchStateFromServer(
      scope,
      stored
        ? {
            ...stored,
            version: outbox?.lastKnownVersion || stored.version,
          }
        : null,
    );

    if (response.status === 401 || response.status === 403) {
      notifySessionInvalid();
      throw new StateClientError(
        "Unauthorized.",
        response.status,
        "unauthorized",
      );
    }

    if (response.status === 304 && stored) {
      degradedReadScopes.delete(scope);
      if (outbox?.pendingOps.length) {
        return replayOutbox(scope, {
          data: stored.data,
          version: outbox.lastKnownVersion || stored.version,
          degraded: Boolean(stored.degraded),
          warning: stored.warning,
        });
      }

      return {
        data: stored.data,
        version: stored.version,
        degraded: Boolean(stored.degraded),
        blocked: false,
        warning: stored.warning,
      };
    }

    if (!response.ok) {
      const requestId = response.headers?.get?.("x-request-id") || undefined;
      const err = new StateClientError(
        `State request failed for "${scope}" (HTTP ${response.status}).`,
        response.status,
        "server",
        undefined,
        {
          requestId,
          endpoint: buildStateUrl(scope),
          method: "GET",
        },
      );
      if (response.status >= 500 && !degradedReadScopes.has(scope)) {
        console.warn(`State sync degraded for "${scope}" (HTTP ${response.status}).`);
      }
      throw err;
    }

    const parsed =
      await parseJsonResponse<StateEnvelope<StateScopeDataMap[TScope]>>(
        response,
      );

    if (outbox?.pendingOps.length) {
      return replayOutbox(scope, parsed);
    }

    writeSnapshot(scope, {
      data: parsed.data,
      version: parsed.version,
      degraded: parsed.degraded,
      warning: parsed.warning,
    });

    degradedReadScopes.delete(scope);

    return {
      data: parsed.data,
      version: parsed.version,
      degraded: parsed.degraded,
      blocked: false,
      warning: parsed.warning,
    };
  } catch (error) {
    if (error instanceof StateClientError && error.code === "unauthorized") {
      throw error;
    }

    degradedReadScopes.add(scope);

    if (stored) {
      return {
        data: stored.data,
        version: outbox?.lastKnownVersion || stored.version,
        degraded: true,
        blocked: outbox?.blocked,
        warning: stored.warning ?? SYNC_WARNING_CLIENT_NETWORK,
      };
    }

    return {
      data: deepClone(getDefaultScopeData(scope)),
      version: "",
      degraded: true,
      blocked: outbox?.blocked,
      warning: SYNC_WARNING_CLIENT_NETWORK,
    };
  }
};

export const retryScopeSync = async <TScope extends StateScope>(
  scope: TScope,
): Promise<ScopeSnapshot<StateScopeDataMap[TScope]>> => {
  const outbox = readOutbox(scope);
  if (outbox) {
    writeOutbox(scope, {
      ...outbox,
      blocked: false,
    });
  }

  return readScope(scope);
};

export const mutateScope = async <TScope extends StateScope>(
  scope: TScope,
  options: {
    op: string;
    payload: unknown;
    optimisticData: StateScopeDataMap[TScope];
  },
): Promise<ScopeSnapshot<StateScopeDataMap[TScope]>> => {
  if (isMockMode()) {
    setMockState(scope, options.optimisticData);
    return {
      data: options.optimisticData,
      version: "mock-version",
      degraded: false,
      blocked: false,
      warning: undefined,
    };
  }

  const outbox = readOutbox(scope);
  if (outbox?.blocked) {
    throw new StateClientError(
      "Sync is blocked for this section. Refresh and retry.",
      409,
      "conflict",
    );
  }

  const latestSnapshot = await readScope(scope);
  const currentVersion =
    readOutbox(scope)?.lastKnownVersion || latestSnapshot.version;

  try {
    const response = await postMutation(scope, {
      baseVersion: currentVersion,
      op: options.op,
      payload: options.payload,
    });

    if (response.status === 401 || response.status === 403) {
      notifySessionInvalid();
      throw new StateClientError(
        "Unauthorized.",
        response.status,
        "unauthorized",
      );
    }

    if (response.status === 409) {
      const conflict = await parseJsonResponse<ConflictResponse>(response);
      throw new StateClientError(conflict.conflict, 409, "conflict", conflict);
    }

    if (response.status >= 500) {
      console.warn(
        `Server mutation unavailable for "${scope}" (${options.op}, HTTP ${response.status}) — queueing locally.`,
      );
      return queueMutation(
        scope,
        options.op,
        options.payload,
        options.optimisticData,
        currentVersion,
      );
    }

    if (!response.ok) {
      const requestId = response.headers?.get?.("x-request-id") || undefined;
      throw new StateClientError(
        "Mutation failed.",
        response.status,
        "invalid",
        undefined,
        {
          requestId,
          endpoint: buildStateUrl(scope, true),
          method: "POST",
        },
      );
    }

    const parsed =
      await parseJsonResponse<MutationResponse<StateScopeDataMap[TScope]>>(
        response,
      );
    clearOutbox(scope);
    writeSnapshot(scope, {
      data: parsed.data,
      version: parsed.version,
      degraded: false,
    });

    return {
      data: parsed.data,
      version: parsed.version,
      degraded: false,
      blocked: false,
      warning: undefined,
    };
  } catch (error) {
    if (error instanceof StateClientError) {
      if (
        error.code === "unauthorized" ||
        error.code === "conflict" ||
        error.code === "invalid"
      ) {
        throw error;
      }

      return queueMutation(
        scope,
        options.op,
        options.payload,
        options.optimisticData,
        currentVersion,
      );
    }

    return queueMutation(
      scope,
      options.op,
      options.payload,
      options.optimisticData,
      currentVersion,
    );
  }
};

export const flushPendingSync = async (): Promise<OutboxStatusSummary> => {
  const summary = getOutboxStatusSummary();

  const pendingScopeSet = new Set(summary.pendingScopes.map((e) => e.scope));
  const degradedOnlyScopes = [...degradedReadScopes].filter(
    (s) => !pendingScopeSet.has(s),
  );

  const allScopesToRetry = [
    ...summary.pendingScopes.map((e) => e.scope),
    ...degradedOnlyScopes,
  ];

  if (allScopesToRetry.length === 0) {
    return summary;
  }

  await Promise.allSettled(
    allScopesToRetry.map((scope) => retryScopeSync(scope)),
  );

  return getOutboxStatusSummary();
};
