import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { areDeeplyEqual } from "@/utils";
import type { User } from "@/shared/types";
import type { StateScope, StateScopeDataMap } from "@/services/state/types";
import { useSyncedScope } from "./useSyncedScope";

export interface CollectionOptions {
  pollingInterval?: number;
  isPaused?: boolean;
}

export type CollectionScope = {
  [K in StateScope]: StateScopeDataMap[K] extends Array<unknown> ? K : never;
}[StateScope];

const getCollectionItemId = (item: unknown): string | undefined => {
  if (typeof item !== "object" || item === null || !("id" in item)) {
    return undefined;
  }

  const { id } = item as { id: unknown };
  return typeof id === "string" ? id : undefined;
};

const hasLocalOnlyRows = <T>(current: T[], polled: T[]): boolean => {
  const polledIds = new Set<string>();
  for (const item of polled) {
    const id = getCollectionItemId(item);
    if (id) {
      polledIds.add(id);
    }
  }

  return current.some((item) => {
    const id = getCollectionItemId(item);
    return Boolean(id && !polledIds.has(id));
  });
};

export const useCollection = <T>(
  scope: CollectionScope,
  currentUser: User | null | undefined,
  options: CollectionOptions = {},
) => {
  const { pollingInterval = 15000, isPaused = false } = options;
  const {
    data: remoteData,
    snapshot,
    error,
    isLoading,
    isMutating,
    isDegraded,
    isSyncBlocked,
    syncWarning,
    refresh,
    retrySync,
    mutate,
  } = useSyncedScope(scope, { pollingInterval, isPaused });
  const polledData = useMemo(() => (remoteData as T[]) ?? [], [remoteData]);
  const [data, setData] = useState<T[]>(polledData);
  const dataRef = useRef<T[]>(data);
  dataRef.current = data;

  useEffect(() => {
    if (isMutating) {
      return;
    }

    setData((current) => {
      if (areDeeplyEqual(current, polledData)) {
        return current;
      }

      // Avoid overwriting optimistic rows with a stale poll that finished before refresh().
      if (snapshot?.degraded || snapshot?.blocked) {
        if (hasLocalOnlyRows(current, polledData)) {
          return current;
        }
      }

      return polledData;
    });
  }, [isMutating, polledData, snapshot?.blocked, snapshot?.degraded]);

  const performMutation = useCallback(
    async (op: string, payload: unknown, optimisticData: T[]) => {
      if (!currentUser) {
        throw new Error("Profile required");
      }

      const previousData = dataRef.current;
      setData(optimisticData);

      try {
        const nextSnapshot = await mutate({
          op,
          payload,
          optimisticData: optimisticData as StateScopeDataMap[CollectionScope],
        });
        setData(nextSnapshot.data as T[]);
        if (nextSnapshot.degraded) {
          throw new Error(
            nextSnapshot.warning ??
              "Change was kept locally because shared sync is unavailable. Retry sync when you are back online.",
          );
        }
        return true;
      } catch (mutationError) {
        // If the server explicitly rejected the mutation (conflict, invalid,
        // unauthorized), immediately roll back optimistic state instead of
        // waiting for the next polling cycle.
        const isQueuedOffline =
          mutationError instanceof Error &&
          (mutationError.message.includes("kept locally") ||
            mutationError.message.includes("waiting to sync") ||
            mutationError.message.includes("back online"));
        if (!isQueuedOffline) {
          setData(previousData);
        }
        throw mutationError;
      }
    },
    [currentUser, mutate],
  );

  return {
    data,
    isLoading,
    isSubmitting: isMutating,
    error,
    isDegraded,
    isSyncBlocked,
    syncWarning,
    refresh,
    retrySync,
    performMutation,
  };
};
