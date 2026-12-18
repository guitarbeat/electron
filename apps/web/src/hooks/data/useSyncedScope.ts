import { useCallback, useContext, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserContext } from "@/app/providers/UserProvider";
import { isMockMode } from "@/services/state/mocks";
import { getStoredScopeSnapshot } from "@/services/state/storage";
import {
  mutateScope,
  readScope,
  retryScopeSync,
} from "@/services/state/syncEngine";
import type { StateScope, StateScopeDataMap } from "@/services/state/types";

export interface SyncedScopeOptions {
  pollingInterval?: number;
  isPaused?: boolean;
}

export interface ScopeMutation<TScope extends StateScope> {
  op: string;
  payload: unknown;
  optimisticData: StateScopeDataMap[TScope];
}

export const useSyncedScope = <TScope extends StateScope>(
  scope: TScope,
  options: SyncedScopeOptions = {},
) => {
  const { pollingInterval = 15000, isPaused = false } = options;
  const userContext = useContext(UserContext);
  const isSessionLoading = userContext?.isSessionLoading ?? false;
  const hasSessionAccess = userContext ? userContext.hasAccess : true;
  const canSync = !isSessionLoading && hasSessionAccess;
  const allowLocalSnapshot = hasSessionAccess || isMockMode();

  const queryClient = useQueryClient();
  const [mutationsInFlight, setMutationsInFlight] = useState(0);
  const query = useQuery({
    queryKey: [scope],
    queryFn: () => readScope(scope),
    enabled: canSync,
    initialData: () =>
      allowLocalSnapshot ? getStoredScopeSnapshot(scope) : undefined,
    // Saved snapshot renders immediately, while remaining stale so the first
    // mount always triggers a fresh network read.
    initialDataUpdatedAt: 0,
    refetchInterval: isPaused || !canSync ? false : pollingInterval,
    refetchOnWindowFocus: !isPaused && canSync,
    structuralSharing: false,
  });

  const mutate = useCallback(
    async (mutation: ScopeMutation<TScope>) => {
      setMutationsInFlight((count) => count + 1);
      try {
        const snapshot = await mutateScope(scope, mutation);
        await queryClient.invalidateQueries({ queryKey: [scope] });
        return snapshot;
      } finally {
        setMutationsInFlight((count) => count - 1);
      }
    },
    [queryClient, scope],
  );

  const retrySync = useCallback(async () => {
    if (!canSync) {
      await userContext?.refreshSession();
      return;
    }
    await retryScopeSync(scope);
    void query.refetch();
  }, [canSync, query, scope, userContext]);

  const snapshot = allowLocalSnapshot ? query.data : undefined;
  return {
    data: snapshot?.data as StateScopeDataMap[TScope] | undefined,
    snapshot,
    error: allowLocalSnapshot && query.error instanceof Error ? query.error : null,
    isLoading:
      isSessionLoading || (canSync ? query.isLoading : false),
    isMutating: mutationsInFlight > 0,
    isDegraded: snapshot?.degraded ?? false,
    isSyncBlocked: snapshot?.blocked ?? false,
    syncWarning: snapshot?.warning,
    refresh: query.refetch,
    retrySync,
    mutate,
  };
};

export const useMoviesScope = (options?: SyncedScopeOptions) =>
  useSyncedScope("movies", options);

export const useSuggestionsScope = (options?: SyncedScopeOptions) =>
  useSyncedScope("suggestions", options);
