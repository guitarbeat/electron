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
import { useToast } from "./ToastProvider";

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

export interface PwaInstallContextValue {
  canInstall: boolean;
  isStandalone: boolean;
  openInstallDialog: () => void;
}

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export const usePwaInstall = (): PwaInstallContextValue => {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error("usePwaInstall must be used within PwaInstallProvider");
  }
  return ctx;
};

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

export const PwaInstallProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { showToast } = useToast();
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const autoShownRef = useRef(false);

  const [canInstall, setCanInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(readStandaloneMode);

  useEffect(() => {
    if (window.__electronDeferredInstallPrompt) {
      promptRef.current = window.__electronDeferredInstallPrompt;
      if (!readStandaloneMode()) setCanInstall(true);
    }
  }, []);

  useEffect(() => {
    const handler = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      promptRef.current = e;
      if (!readStandaloneMode()) {
        setCanInstall(true);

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

  useEffect(() => {
    const refresh = () => setIsStandalone(readStandaloneMode());
    window.addEventListener("appinstalled", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("appinstalled", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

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
