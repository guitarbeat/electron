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

  const applySessionState = useCallback((nextState: SessionState) => {
    if (typeof nextState.token === "string" && nextState.token.trim()) {
      setStoredSessionToken(nextState.token);
    } else if (nextState.token === null || !nextState.hasAccess) {
      setStoredSessionToken(null);
    }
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
      if (isInitialLoad) setIsSessionLoading(true);
      try {
        let response: Response;
        try {
          const token = getStoredSessionToken();
          response = await fetch("/api/session", {
            method: "GET",
            credentials: "include",
            cache: "no-store",
            ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
          });
        } catch {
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

        const session = (await response.json()) as SessionState;
        applySessionState(session);
      } finally {
        if (isInitialLoad) {
          hasHydratedSessionRef.current = true;
          setIsSessionLoading(false);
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
        const response = await fetch(url, {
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

        const session = (await response.json()) as SessionState;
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
          const response = await fetch("/api/session/profile", {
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

          const session = (await response.json()) as SessionState;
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
