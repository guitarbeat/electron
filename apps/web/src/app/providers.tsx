/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@/shared/types";
import { applyTheme, getAppTheme, type ThemeName } from "@/theme/tokens";
import { Toast } from "@/components/ui";
import {
  getStoredSessionToken,
  sessionInvalidationEvent,
  setStoredSessionToken,
  type SessionState,
} from "@/services/state";
import {
  consoleError,
  getErrorMessage,
  readApiError,
} from "@/utils";
import { usePins } from "@/hooks";
import { TopFrameProvider } from "@/app/TopFramePanels";
import {
  ThemeContext,
  ToastContext,
  ToastViewportContext,
  UserContext,
  ViewportProvider,
  useToast,
  useUser,
  type ToastInput,
} from "./providerContexts";


/**
 * Consolidated Context Providers
 * Combines Theme, Toast, and User contexts
 */

// ============================================================================
// Theme Context
// ============================================================================

export const ThemeProvider: React.FC<{
  children: ReactNode;
  themeName?: ThemeName;
}> = ({ children, themeName = "movies" }) => {
  const theme = useMemo(() => getAppTheme(themeName), [themeName]);

  useEffect(() => {
    applyTheme(themeName);
  }, [themeName]);

  const value = useMemo(
    () => ({
      currentTheme: themeName,
      theme,
    }),
    [themeName, theme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

// ============================================================================
// Toast Context
// ============================================================================

interface ToastRecord extends ToastInput {
  id: string;
}

const toastId = () => {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  }

  return `toast-${Date.now()}`;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [toastViewport, setToastViewport] = useState<HTMLDivElement | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const showToast = useCallback((input: ToastInput) => {
    const id = toastId();
    const actionLabel =
      input.actionLabel || (input.onUndo ? "Undo" : undefined);
    const onAction = input.onAction || input.onUndo;

    setToasts((current) => [
      ...current.slice(-2),
      {
        ...input,
        id,
        actionLabel,
        onAction,
      },
    ]);

    return id;
  }, []);

  const value = useMemo(
    () => ({
      showToast,
      dismissToast,
      clearToasts,
    }),
    [showToast, dismissToast, clearToasts],
  );

  return (
    <ToastContext.Provider value={value}>
      <ToastViewportContext.Provider value={setToastViewport}>
        {children}
        {toastViewport && toasts.length > 0 ? createPortal(
          <div className="navbar-toast-stack" aria-live="polite" aria-atomic="false">
            {toasts.map((toast) => (
              <Toast
                key={toast.id}
                message={toast.message}
                type={toast.type}
                duration={toast.duration}
                persistent={toast.persistent}
                onDismiss={() => dismissToast(toast.id)}
                actionLabel={toast.actionLabel}
                onAction={toast.onAction}
              />
            ))}
          </div>,
          toastViewport,
        ) : null}
      </ToastViewportContext.Provider>
    </ToastContext.Provider>
  );
};

// ============================================================================
// User Context
// ============================================================================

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
          // Keep an already-valid session during transient network failures.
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
          // Only an explicit auth failure proves the cookie is invalid.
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
          throw await readApiError(
            response,
            "Failed to log out profile.",
            { method: "DELETE", endpoint: "/api/session/profile" },
          );
        }

        const session = (await response.json()) as SessionState;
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

/** Global augmentation for the deferred install prompt set in index.html */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __electronDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

/**
 * PwaInstallProvider — native PWA install prompt without lit or @khmyznikov/pwa-install.
 *
 * Uses the browser's beforeinstallprompt event directly. On iOS Safari (which
 * doesn't fire beforeinstallprompt), install instructions are shown via toast.
 */
// ── Types ──────────────────────────────────────────────────────────

export interface PwaInstallContextValue {
  canInstall: boolean;
  isStandalone: boolean;
  openInstallDialog: () => void;
}

// ── Context ────────────────────────────────────────────────────────

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export const usePwaInstall = (): PwaInstallContextValue => {
  const ctx = useContext(PwaInstallContext);
  if (!ctx)
    throw new Error("usePwaInstall must be used within PwaInstallProvider");
  return ctx;
};

// ── Helpers ────────────────────────────────────────────────────────

const readStandaloneMode = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    return (
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(display-mode: standalone)").matches) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true
    );
  } catch {
    return false;
  }
};

/** True on iOS Safari, which doesn't fire beforeinstallprompt */
const isIosSafari = (): boolean =>
  typeof navigator !== "undefined" &&
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !(window as Window & { MSStream?: unknown }).MSStream;

// ── Provider ───────────────────────────────────────────────────────

export const PwaInstallProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { showToast } = useToast();
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const autoShownRef = useRef(false);

  const [canInstall, setCanInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(readStandaloneMode);

  // Pick up a deferred prompt set by index.html before React boots
  useEffect(() => {
    if (window.__electronDeferredInstallPrompt) {
      promptRef.current = window.__electronDeferredInstallPrompt;
      if (!readStandaloneMode()) setCanInstall(true);
    }
  }, []);

  // Listen for the install prompt event
  useEffect(() => {
    const handler = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      promptRef.current = e;
      if (!readStandaloneMode()) {
        setCanInstall(true);

        // Auto-prompt after a short delay (mirrors old pwa-install behaviour)
        if (!autoShownRef.current) {
          autoShownRef.current = true;
          window.setTimeout(() => {
            if (!readStandaloneMode() && promptRef.current) {
              void promptRef.current.prompt();
            }
          }, 1400);
        }
      }
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  // Track standalone mode changes
  useEffect(() => {
    const refresh = () => setIsStandalone(readStandaloneMode());
    window.addEventListener("appinstalled", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("appinstalled", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // After successful install
  useEffect(() => {
    const handler = () => {
      setCanInstall(false);
      setIsStandalone(true);
      showToast({
        type: "success",
        message:
          "Electron is installed. Open it from your home screen or dock.",
      });
    };
    window.addEventListener("appinstalled", handler);
    return () => window.removeEventListener("appinstalled", handler);
  }, [showToast]);

  const openInstallDialog = useCallback(async () => {
    if (isStandalone) return;

    if (promptRef.current) {
      await promptRef.current.prompt();
      const { outcome } = await promptRef.current.userChoice;
      if (outcome === "accepted") setCanInstall(false);
      promptRef.current = null;
      return;
    }

    if (isIosSafari()) {
      showToast({
        type: "info",
        message: 'To install: tap the Share button, then "Add to Home Screen".',
      });
    }
  }, [isStandalone, showToast]);

  const value = useMemo(
    () => ({ canInstall, isStandalone, openInstallDialog }),
    [canInstall, isStandalone, openInstallDialog],
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
    </PwaInstallContext.Provider>
  );
};

interface ProfileSelectionContextValue {
  currentUser: User | null;
  activeUsers: User[];
  isDisabled: boolean;
  isSavingPin: boolean;
  selectionError: string | null;
  userHasPin: (user: User) => boolean;
  userNeedsPin: (user: User) => boolean;
  selectProfile: (profile: User) => void;
  requestLogin: (preferredUser?: User) => void;
  handleLogout: () => void;
  handleLogoutUser: (user: User) => void;
  openPinSettings: (userToEdit?: User | null) => void;
  clearSelectionError: () => void;
}

interface PinPanelContextValue {
  pendingUser: User | null;
  pinSettingsUser: User | null;
  isChoosingProfile: boolean;
  pinMode: "set" | "change";
  isVerifying: boolean;
  isSavingPin: boolean;
  handleChooseProfile: (profile: User) => void;
  cancelChooser: () => void;
  handlePinSubmit: (pin: string) => Promise<boolean>;
  handlePinSettingsCancel: () => void;
  handlePinSettingsSubmit: (pin: string, newPin?: string) => Promise<boolean>;
  clearPendingUser: () => void;
}

const ProfileSelectionContext =
  createContext<ProfileSelectionContextValue | null>(null);

const PinPanelContext = createContext<PinPanelContextValue | null>(null);

const FALLBACK_PROFILE_SELECTION: ProfileSelectionContextValue = {
  currentUser: null,
  activeUsers: [],
  isDisabled: false,
  isSavingPin: false,
  selectionError: null,
  userHasPin: () => true,
  userNeedsPin: () => false,
  selectProfile: (profile: User) => {
    if (typeof document !== "undefined") {
      const btn = document.querySelector<HTMLButtonElement>(
        `.profile-switcher-btn--${profile.toLowerCase()}`,
      );
      btn?.click();
    }
  },
  requestLogin: (preferredUser?: User) => {
    if (typeof document !== "undefined") {
      const target = preferredUser ?? "Aaron";
      const btn = document.querySelector<HTMLButtonElement>(
        `.profile-switcher-btn--${target.toLowerCase()}`,
      );
      btn?.click();
    }
  },
  handleLogout: () => {},
  handleLogoutUser: () => {},
  openPinSettings: () => {},
  clearSelectionError: () => {},
};

export const useProfileSelection = (): ProfileSelectionContextValue => {
  const context = useContext(ProfileSelectionContext);
  return context ?? FALLBACK_PROFILE_SELECTION;
};

export const usePinPanel = (): PinPanelContextValue => {
  const context = useContext(PinPanelContext);
  if (!context) {
    throw new Error("usePinPanel must be used within ProfilePinProvider");
  }
  return context;
};

export const ProfilePinProvider: FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { currentUser, activeUsers, setCurrentUser, logoutUser } = useUser();
  const { userHasPin, userNeedsPin, verifyUserPin, setUserPin, isLoading } =
    usePins();
  const [isChoosingProfile, setIsChoosingProfile] = useState(false);
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [pinSettingsUser, setPinSettingsUser] = useState<User | null>(null);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const pinMode: "set" | "change" =
    pinSettingsUser && userHasPin(pinSettingsUser) ? "change" : "set";

  const clearSelectionError = useCallback(() => {
    setSelectionError(null);
  }, []);

  const handleLogout = useCallback(async () => {
    setSelectionError(null);
    await logoutUser(null);
  }, [logoutUser]);

  const handleLogoutGuarded = useCallback(() => {
    if (isLoading || isVerifying) return;
    setSelectionError(null);
    void (async () => {
      try {
        await handleLogout();
      } catch (err) {
        setSelectionError(
          getErrorMessage(err, "Unable to update the profile session."),
        );
      }
    })();
  }, [handleLogout, isLoading, isVerifying]);

  const handleLogoutUserGuarded = useCallback(
    (user: User) => {
      if (isLoading || isVerifying) return;
      setSelectionError(null);
      void (async () => {
        try {
          await logoutUser(user);
        } catch (err) {
          setSelectionError(
            getErrorMessage(err, "Unable to update the profile session."),
          );
        }
      })();
    },
    [isLoading, isVerifying, logoutUser],
  );

  const selectProfile = useCallback(
    (profile: User) => {
      if (isLoading || isVerifying) return;
      setSelectionError(null);
      setIsChoosingProfile(false);
      if (userHasPin(profile) && !activeUsers.includes(profile)) {
        setPendingUser(profile);
        return;
      }
      void (async () => {
        try {
          if (await setCurrentUser(profile)) {
            if (userNeedsPin(profile)) setPinSettingsUser(profile);
          }
        } catch (err) {
          consoleError("Profile selection failed:", err, {
            module: "ProfilePinProvider",
            profile,
          });
          setSelectionError(
            getErrorMessage(err, "Profile login is unavailable right now."),
          );
        }
      })();
    },
    [
      isLoading,
      isVerifying,
      setCurrentUser,
      userHasPin,
      userNeedsPin,
      activeUsers,
    ],
  );

  const requestLogin = useCallback(
    (preferredUser?: User) => {
      if (isLoading || isVerifying) return;
      setSelectionError(null);
      if (preferredUser) {
        selectProfile(preferredUser);
      } else if (!currentUser) {
        setIsChoosingProfile(true);
      }
    },
    [currentUser, isLoading, isVerifying, selectProfile],
  );

  const handleChooseProfile = useCallback(
    (profile: User) => {
      setIsChoosingProfile(false);
      selectProfile(profile);
    },
    [selectProfile],
  );

  const cancelChooser = useCallback(() => {
    setIsChoosingProfile(false);
  }, []);

  const handlePinSubmit = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!pendingUser) return false;
      setIsVerifying(true);
      try {
        const ok = await setCurrentUser(pendingUser, pin);
        if (ok) {
          setPendingUser(null);
          setSelectionError(null);
        }
        return ok;
      } finally {
        setIsVerifying(false);
      }
    },
    [pendingUser, setCurrentUser],
  );

  const openPinSettings = useCallback(
    (userToEdit?: User | null) => {
      const target = userToEdit || currentUser;
      if (!target || isLoading || isVerifying || isSavingPin) return;
      setSelectionError(null);
      setPinSettingsUser(target);
    },
    [currentUser, isLoading, isSavingPin, isVerifying],
  );

  const clearPendingUser = useCallback(() => {
    setPendingUser(null);
    setSelectionError(null);
  }, []);

  const handlePinSettingsCancel = useCallback(() => {
    const required =
      pinSettingsUser && userNeedsPin(pinSettingsUser) ? pinSettingsUser : null;
    setPinSettingsUser(null);
    setSelectionError(null);
    if (required) handleLogoutGuarded();
  }, [handleLogoutGuarded, pinSettingsUser, userNeedsPin]);

  const handlePinSettingsSubmit = useCallback(
    async (pin: string, newPin?: string): Promise<boolean> => {
      if (!pinSettingsUser) return false;
      setIsSavingPin(true);
      try {
        if (pinMode === "set") {
          const saved = await setUserPin(pinSettingsUser, pin);
          if (saved) setPinSettingsUser(null);
          return saved;
        }
        if (!newPin) return verifyUserPin(pinSettingsUser, pin);
        if (!(await verifyUserPin(pinSettingsUser, pin))) return false;
        const saved = await setUserPin(pinSettingsUser, newPin);
        if (saved) setPinSettingsUser(null);
        return saved;
      } finally {
        setIsSavingPin(false);
      }
    },
    [pinMode, pinSettingsUser, setUserPin, verifyUserPin],
  );

  const selectionValue = useMemo(
    () => ({
      currentUser,
      activeUsers,
      isDisabled: isLoading || isVerifying,
      isSavingPin,
      selectionError,
      userHasPin,
      userNeedsPin,
      selectProfile,
      requestLogin,
      handleLogout: handleLogoutGuarded,
      handleLogoutUser: handleLogoutUserGuarded,
      openPinSettings,
      clearSelectionError,
    }),
    [
      currentUser,
      activeUsers,
      handleLogoutGuarded,
      handleLogoutUserGuarded,
      isLoading,
      isSavingPin,
      isVerifying,
      openPinSettings,
      selectProfile,
      requestLogin,
      selectionError,
      userHasPin,
      userNeedsPin,
      clearSelectionError,
    ],
  );

  const pinPanelValue = useMemo(
    () => ({
      pendingUser,
      pinSettingsUser,
      isChoosingProfile,
      pinMode,
      isVerifying,
      isSavingPin,
      handleChooseProfile,
      cancelChooser,
      handlePinSubmit,
      handlePinSettingsCancel,
      handlePinSettingsSubmit,
      clearPendingUser,
    }),
    [
      clearPendingUser,
      handleChooseProfile,
      cancelChooser,
      handlePinSettingsCancel,
      handlePinSettingsSubmit,
      handlePinSubmit,
      isChoosingProfile,
      isSavingPin,
      isVerifying,
      pendingUser,
      pinMode,
      pinSettingsUser,
    ],
  );

  return (
    <ProfileSelectionContext.Provider value={selectionValue}>
      <PinPanelContext.Provider value={pinPanelValue}>
        {children}
      </PinPanelContext.Provider>
    </ProfileSelectionContext.Provider>
  );
};

interface AppProvidersProps {
  children: ReactNode;
  themeName?: ThemeName;
}

export const AppProviders: React.FC<AppProvidersProps> = ({
  children,
  themeName = "movies",
}) => {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60_000,
            gcTime: 30 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TopFrameProvider>
      <UserProvider>
        <ProfilePinProvider>
          <ToastProvider>
            <PwaInstallProvider>
              <ViewportProvider>
                <ThemeProvider themeName={themeName}>{children}</ThemeProvider>
              </ViewportProvider>
            </PwaInstallProvider>
          </ToastProvider>
        </ProfilePinProvider>
      </UserProvider>
      </TopFrameProvider>
    </QueryClientProvider>
  );
};
