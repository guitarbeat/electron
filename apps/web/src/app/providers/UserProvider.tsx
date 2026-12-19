/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { QueryClientContext } from "@tanstack/react-query";
import type { User } from "@/shared/types";
import {
  getStoredSessionToken,
  sessionInvalidationEvent,
  setStoredSessionToken,
} from "@/services/state/session";
import { clearInMemoryState } from "@/services/state/syncEngine";
import type { SessionState } from "@/services/state/types";
import { consoleError, getErrorMessage, readApiError } from "@/utils";

export interface UserContextType {
  hasAccess: boolean;
  pinProtectedUsers: User[];
  usersMissingPins: User[];
  isSessionLoading: boolean;
  currentUser: User | null;
  activeUsers: User[];
  setCurrentUser: (user: User | null, pin?: string) => Promise<boolean>;
  logoutUser: (user?: User | null) => Promise<boolean>;
  refreshSession: () => Promise<void>;
}

export const UserContext = createContext<UserContextType | undefined>(
  undefined,
);

export const useUser = (): UserContextType => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
};

export const useAppSession = (): Pick<
  UserContextType,
  | "hasAccess"
  | "pinProtectedUsers"
  | "usersMissingPins"
  | "isSessionLoading"
  | "refreshSession"
> => {
  const context = useUser();
  return useMemo(
    () => ({
      hasAccess: context.hasAccess,
      pinProtectedUsers: context.pinProtectedUsers,
      usersMissingPins: context.usersMissingPins,
      isSessionLoading: context.isSessionLoading,
      refreshSession: context.refreshSession,
    }),
    [
      context.hasAccess,
      context.pinProtectedUsers,
      context.usersMissingPins,
      context.isSessionLoading,
      context.refreshSession,
    ],
  );
};

const SESSION_REQUEST_TIMEOUT_MS = 6_000;

const VALID_USERS: readonly User[] = ["Aaron", "Electra"];
const isUser = (value: unknown): value is User =>
  typeof value === "string" && (VALID_USERS as readonly string[]).includes(value);

const normalizeSessionState = (raw: unknown): SessionState | null => {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const currentUser = isUser(record.currentUser) ? record.currentUser : null;
  const activeUsers = Array.isArray(record.activeUsers)
    ? record.activeUsers.filter(isUser)
    : undefined;
  const pinProtectedUsers = Array.isArray(record.pinProtectedUsers)
    ? record.pinProtectedUsers.filter(isUser)
    : [];
  const usersMissingPins = Array.isArray(record.usersMissingPins)
    ? record.usersMissingPins.filter(isUser)
    : [];
  const token =
    typeof record.token === "string" || record.token === null
      ? record.token
      : undefined;

  return {
    hasAccess: Boolean(record.hasAccess),
    currentUser,
    activeUsers,
    pinProtectedUsers,
    usersMissingPins,
    token,
  };
};

const fetchSessionWithTimeout = async (
  input: string,
  init: RequestInit,
): Promise<Response> => {
  if (typeof AbortController === "undefined") {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    SESSION_REQUEST_TIMEOUT_MS,
  );
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

const isJsonResponse = (response: Response): boolean => {
  const contentType = response.headers?.get?.("content-type") ?? "";
  return !contentType || contentType.toLowerCase().includes("json");
};

const SESSION_RETRY_DELAY_MS = 400;

const waitMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const readSessionPayload = async (response: Response): Promise<SessionState> => {
  if (!isJsonResponse(response)) {
    throw new Error("Received a non-JSON session response from the server.");
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch (error) {
    throw new Error("Received an invalid session response from the server.", {
      cause: error,
    });
  }

  const normalized = normalizeSessionState(raw);
  if (!normalized) {
    throw new Error("Received a malformed session payload from the server.");
  }
  return normalized;
};

export const UserProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const [currentUser, setCurrentUserState] = useState<User | null>(null);
  const [activeUsers, setActiveUsersState] = useState<User[]>([]);
  const [hasAccess, setHasAccess] = useState(false);
  const [pinProtectedUsers, setPinProtectedUsers] = useState<User[]>([]);
  const [usersMissingPins, setUsersMissingPins] = useState<User[]>([]);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const hasHydratedSessionRef = useRef(false);
  const sessionRefreshRef = useRef<Promise<void> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // /api/state/* reads require a profile session. When a guest signs in,
  // refetch every synced scope right away instead of waiting for polling.
  const queryClient = useContext(QueryClientContext);
  const previousHasAccessRef = useRef(false);
  useEffect(() => {
    if (hasAccess && !previousHasAccessRef.current) {
      void queryClient?.invalidateQueries();
    }
    previousHasAccessRef.current = hasAccess;
  }, [hasAccess, queryClient]);

  const applySessionState = useCallback((nextState: SessionState) => {
    if (typeof nextState.token === "string" && nextState.token.trim()) {
      setStoredSessionToken(nextState.token);
    } else if (nextState.token === null || !nextState.hasAccess) {
      setStoredSessionToken(null);
    }
    if (!isMountedRef.current) return;
    setHasAccess(nextState.hasAccess);
    setCurrentUserState(nextState.currentUser);
    setActiveUsersState(
      nextState.activeUsers && nextState.activeUsers.length > 0
        ? nextState.activeUsers
        : nextState.currentUser
          ? [nextState.currentUser]
          : [],
    );
    setPinProtectedUsers(nextState.pinProtectedUsers);
    setUsersMissingPins(nextState.usersMissingPins);
  }, []);

  const clearSessionState = useCallback(() => {
    setStoredSessionToken(null);
    clearInMemoryState();
    if (!isMountedRef.current) return;
    setHasAccess(false);
    setCurrentUserState(null);
    setActiveUsersState([]);
    setPinProtectedUsers([]);
    setUsersMissingPins([]);
  }, []);

  const refreshSession = useCallback(async () => {
    if (sessionRefreshRef.current) return sessionRefreshRef.current;

    const refresh = (async () => {
      const isInitialLoad = !hasHydratedSessionRef.current;
      if (isInitialLoad && isMountedRef.current) setIsSessionLoading(true);
      const requestSession = () => {
        const token = getStoredSessionToken();
        return fetchSessionWithTimeout("/api/session", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        });
      };

      try {
        let response: Response | null = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            response = await requestSession();
          } catch (error) {
            const isAbort =
              error instanceof DOMException
                ? error.name === "AbortError"
                : error instanceof Error && error.name === "AbortError";
            if (attempt === 0 && !isAbort) {
              await waitMs(SESSION_RETRY_DELAY_MS);
              continue;
            }
            if (isInitialLoad) clearSessionState();
            return;
          }

          const shouldRetry =
            attempt === 0 &&
            (response.status === 502 ||
              response.status === 503 ||
              response.status === 504 ||
              (response.ok && !isJsonResponse(response)));
          if (shouldRetry) {
            await waitMs(SESSION_RETRY_DELAY_MS);
            continue;
          }
          break;
        }

        if (!response) {
          if (isInitialLoad) clearSessionState();
          return;
        }

        if (!response.ok) {
          if (response.status >= 500) {
            consoleError(
              "Session refresh failed:",
              await readApiError(response, "Failed to load session.", {
                method: "GET",
                endpoint: "/api/session",
              }),
              { module: "UserProvider" },
            );
          }
          if (response.status === 401 || response.status === 403) {
            clearSessionState();
          }
          return;
        }

        try {
          const session = await readSessionPayload(response);
          applySessionState(session);
        } catch (error) {
          consoleError("Session response could not be parsed:", error, {
            module: "UserProvider",
          });
          if (isInitialLoad) clearSessionState();
        }
      } finally {
        if (isInitialLoad) {
          hasHydratedSessionRef.current = true;
          if (isMountedRef.current) {
            setIsSessionLoading(false);
          }
        }
        sessionRefreshRef.current = null;
      }
    })();

    sessionRefreshRef.current = refresh;
    return refresh;
  }, [applySessionState, clearSessionState]);

  const logoutUser = useCallback(
    async (user?: User | null) => {
      try {
        const url = user
          ? `/api/session/profile?user=${encodeURIComponent(user)}`
          : "/api/session/profile";
        const token = getStoredSessionToken();
        const response = await fetchSessionWithTimeout(url, {
          method: "DELETE",
          credentials: "include",
          cache: "no-store",
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        });

        if (!response.ok) {
          throw await readApiError(response, "Failed to log out profile.", {
            method: "DELETE",
            endpoint: "/api/session/profile",
          });
        }

        const session = await readSessionPayload(response);
        clearInMemoryState();
        applySessionState(session);
        return true;
      } catch (error) {
        throw new Error(
          getErrorMessage(error, "Profile logout is unavailable right now."),
          { cause: error },
        );
      }
    },
    [applySessionState],
  );

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const handleSessionInvalid = () => {
      void refreshSession();
    };

    window.addEventListener(sessionInvalidationEvent, handleSessionInvalid);
    return () =>
      window.removeEventListener(
        sessionInvalidationEvent,
        handleSessionInvalid,
      );
  }, [refreshSession]);

  const value = useMemo(
    () => ({
      hasAccess,
      pinProtectedUsers,
      usersMissingPins,
      isSessionLoading,
      currentUser,
      activeUsers,
      logoutUser,
      setCurrentUser: async (user: User | null, pin?: string) => {
        if (!user) {
          return logoutUser(null);
        }
        try {
          const token = getStoredSessionToken();
          const response = await fetchSessionWithTimeout("/api/session/profile", {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: token
              ? {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                }
              : {
                  "Content-Type": "application/json",
                },
            body: JSON.stringify({ user, ...(pin ? { pin } : {}) }),
          });

          if (response.status === 401 || response.status === 403) {
            await refreshSession();
            return false;
          }

          if (!response.ok) {
            throw await readApiError(
              response,
              "Failed to update profile session.",
              { method: "POST", endpoint: "/api/session/profile" },
            );
          }

          const session = await readSessionPayload(response);
          applySessionState(session);
          return true;
        } catch (error) {
          throw new Error(
            getErrorMessage(error, "Profile login is unavailable right now."),
            { cause: error },
          );
        }
      },
      refreshSession,
    }),
    [
      activeUsers,
      applySessionState,
      currentUser,
      hasAccess,
      isSessionLoading,
      logoutUser,
      pinProtectedUsers,
      usersMissingPins,
      refreshSession,
    ],
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};
