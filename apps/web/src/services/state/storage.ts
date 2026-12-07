import {
  decodeStorageData,
  deepClone,
  encodeStorageData,
} from "../../utils/core.js";
import { getDefaultScopeData } from "./normalizers.js";
import { getMockScopeData, isMockMode } from "./mocks.js";
import { validateScopeData } from "./schemas.js";
import {
  STATE_SCOPES,
  type OutboxScopeStatus,
  type OutboxStatusSummary,
  type ScopeOutbox,
  type ScopeSnapshot,
  type StateScope,
  type StateScopeDataMap,
  type StoredSnapshot,
} from "./types.js";

const VERSIONED_SNAPSHOT_PREFIX = "movienight_v1_scope_state_v1_";
const LEGACY_SNAPSHOT_PREFIX = "movieList.scopeSnapshot.";
const OUTBOX_PREFIX = "movieList.scopeOutbox.";
const OUTBOX_STATUS_EVENT = "movie-watch-outbox-status";

export const syncOutboxStatusEvent = OUTBOX_STATUS_EVENT;

export const getScopeStorageKey = (scope: StateScope): string =>
  `${VERSIONED_SNAPSHOT_PREFIX}${scope}`;

/** Shown when fetch to /api/state fails (offline, dev server down, CORS). */
export const SYNC_WARNING_CLIENT_NETWORK =
  "Saving on this device — changes will sync when you're back online.";

/** Shown when local mutations are queued and not yet applied on the server. */
export const SYNC_WARNING_OUTBOX =
  "Some changes are waiting to sync to the server.";

const isBrowser = (): boolean => typeof window !== "undefined";

const snapshotKey = (scope: StateScope) => getScopeStorageKey(scope);
const outboxKey = (scope: StateScope) => `${OUTBOX_PREFIX}${scope}`;

// In-memory mock state storage for mutations
const mockStateStore = new Map<StateScope, unknown>();

export const clearStorageMemoryState = (): void => {
  mockStateStore.clear();
};

const readJson = <T>(key: string): T | null => {
  if (!isBrowser()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    try {
      const decoded = decodeStorageData(raw);
      return JSON.parse(decoded) as T;
    } catch {
      return JSON.parse(raw) as T;
    }
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown): void => {
  if (!isBrowser()) {
    return;
  }

  try {
    const encoded = encodeStorageData(JSON.stringify(value));
    window.localStorage.setItem(key, encoded);
  } catch {
    // Ignore storage errors; degraded sync still works in-memory for this session.
  }
};

const removeJson = (key: string): void => {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
};

export const readSnapshot = <TScope extends StateScope>(
  scope: TScope,
): StoredSnapshot<StateScopeDataMap[TScope]> | null => {
  if (!isBrowser()) {
    return null;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(snapshotKey(scope));
    if (!raw) {
      raw = window.localStorage.getItem(`${LEGACY_SNAPSHOT_PREFIX}${scope}`);
    }
  } catch {
    return null;
  }

  if (!raw) {
    return null;
  }

  try {
    let parsed: unknown;
    try {
      const decoded = decodeStorageData(raw);
      parsed = JSON.parse(decoded);
    } catch {
      parsed = JSON.parse(raw);
    }

    if (parsed === undefined) {
      return null;
    }

    const candidateObj =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;

    const candidateData =
      candidateObj && "data" in candidateObj ? candidateObj.data : parsed;

    const validatedData = validateScopeData(scope, candidateData);
    if (validatedData === null) {
      console.warn(
        `Corrupted or obsolete stored data rejected for scope "${scope}".`,
      );
      return null;
    }

    return {
      data: validatedData,
      version:
        candidateObj && typeof candidateObj.version === "string"
          ? candidateObj.version
          : "local-v1",
      degraded:
        candidateObj && typeof candidateObj.degraded === "boolean"
          ? candidateObj.degraded
          : false,
      warning:
        candidateObj && typeof candidateObj.warning === "string"
          ? candidateObj.warning
          : undefined,
    };
  } catch (error) {
    console.warn(`Failed to parse stored snapshot for ${scope}.`, error);
    return null;
  }
};

export const writeSnapshot = <TScope extends StateScope>(
  scope: TScope,
  snapshot: StoredSnapshot<StateScopeDataMap[TScope]>,
): void => {
  writeJson(snapshotKey(scope), snapshot);
  mockStateStore.set(scope, deepClone(snapshot.data));
};

export const getMockState = <TScope extends StateScope>(
  scope: TScope,
): StateScopeDataMap[TScope] => {
  if (mockStateStore.has(scope)) {
    return deepClone(mockStateStore.get(scope)) as StateScopeDataMap[TScope];
  }

  const stored = readSnapshot(scope);
  if (stored?.data !== undefined && stored.data !== null) {
    mockStateStore.set(scope, deepClone(stored.data));
    return deepClone(stored.data) as StateScopeDataMap[TScope];
  }

  const initialMock = getMockScopeData(scope);
  mockStateStore.set(scope, deepClone(initialMock));
  return deepClone(initialMock) as StateScopeDataMap[TScope];
};

export const setMockState = <TScope extends StateScope>(
  scope: TScope,
  data: StateScopeDataMap[TScope],
): void => {
  mockStateStore.set(scope, deepClone(data));
  writeSnapshot(scope, {
    data: deepClone(data),
    version: "mock-version",
    degraded: false,
  });
};

export const readOutbox = (scope: StateScope): ScopeOutbox | null => {
  const parsed = readJson<Partial<ScopeOutbox>>(outboxKey(scope));
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.pendingOps)) {
    return null;
  }

  const validOps = parsed.pendingOps.filter(
    (entry): entry is ScopeOutbox["pendingOps"][number] =>
      Boolean(entry) && typeof entry === "object" && typeof entry.op === "string",
  );

  return {
    scope,
    pendingOps: validOps,
    lastKnownVersion:
      typeof parsed.lastKnownVersion === "string"
        ? parsed.lastKnownVersion
        : "",
    degradedSince:
      typeof parsed.degradedSince === "string"
        ? parsed.degradedSince
        : new Date().toISOString(),
    blocked: Boolean(parsed.blocked),
  };
};

export const getOutboxStatusSummary = (): OutboxStatusSummary => {
  const pendingScopes = STATE_SCOPES.flatMap<OutboxScopeStatus>((scope) => {
    const outbox = readOutbox(scope);
    if (!outbox?.pendingOps.length) {
      return [];
    }

    return [
      {
        scope,
        pendingCount: outbox.pendingOps.length,
        blocked: Boolean(outbox.blocked),
        degradedSince: outbox.degradedSince,
      } satisfies OutboxScopeStatus,
    ];
  });

  return {
    pendingCount: pendingScopes.reduce<number>(
      (total, entry) => total + entry.pendingCount,
      0,
    ),
    blockedCount: pendingScopes.filter((entry) => entry.blocked).length,
    pendingScopes,
    lastDegradedSince: pendingScopes
      .map((entry) => entry.degradedSince)
      .filter((value): value is string => Boolean(value))
      .sort()[0],
  };
};

const emitOutboxStatus = (): void => {
  if (!isBrowser()) {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<OutboxStatusSummary>(OUTBOX_STATUS_EVENT, {
      detail: getOutboxStatusSummary(),
    }),
  );
};

export const writeOutbox = (scope: StateScope, outbox: ScopeOutbox): void => {
  writeJson(outboxKey(scope), outbox);
  emitOutboxStatus();
};

export const clearOutbox = (scope: StateScope): void => {
  removeJson(outboxKey(scope));
  emitOutboxStatus();
};

export const readOptimisticSnapshot = <TScope extends StateScope>(
  scope: TScope,
): ScopeSnapshot<StateScopeDataMap[TScope]> => {
  const snapshot = readSnapshot(scope);
  if (snapshot) {
    const outbox = readOutbox(scope);
    const hasPending = Boolean(outbox?.pendingOps.length);

    return {
      data: snapshot.data,
      version: outbox?.lastKnownVersion ?? snapshot.version ?? "local-v1",
      degraded: hasPending || Boolean(snapshot.degraded),
      blocked: outbox?.blocked,
      warning:
        snapshot.warning ?? (hasPending ? SYNC_WARNING_OUTBOX : undefined),
    };
  }

  if (isMockMode()) {
    return {
      data: getMockState(scope),
      version: "mock-version",
      degraded: false,
      blocked: false,
      warning: undefined,
    };
  }

  return {
    data: deepClone(getDefaultScopeData(scope)),
    version: "",
    degraded: false,
    blocked: false,
    warning: undefined,
  };
};

/**
 * The snapshot saved on this device, or undefined when nothing is saved yet.
 * An empty default must not stand in for "nothing saved": the query would
 * treat it as real data and show an empty list until the next poll.
 */
export const getStoredScopeSnapshot = <TScope extends StateScope>(
  scope: TScope,
): ScopeSnapshot<StateScopeDataMap[TScope]> | undefined =>
  isMockMode() || readSnapshot(scope) ? readOptimisticSnapshot(scope) : undefined;
