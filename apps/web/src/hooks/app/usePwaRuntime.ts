import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePwaInstall } from "@/app/providers";
import { UserContext } from "@/app/providers/UserProvider";
import { useToast } from "@/app/providerContexts";
import {
  getOutboxStatusSummary,
  syncOutboxStatusEvent,
} from "@/services/state/storage";
import { flushPendingSync } from "@/services/state/syncEngine";
import type { OutboxStatusSummary } from "@/services/state/types";

export interface PwaRuntimeResult {
  isOnline: boolean;
  isStandalone: boolean;
  canInstallApp: boolean;
  hasUpdateReady: boolean;
  outboxStatus: OutboxStatusSummary;
  handleApplyUpdate: () => void;
  handleRetryPendingSync: () => void;
  handleInstallApp: () => void;
}

export function usePwaRuntime(): PwaRuntimeResult {
  const { showToast, dismissToast } = useToast();
  const { canInstall, isStandalone, openInstallDialog } = usePwaInstall();
  const userContext = useContext(UserContext);
  const canSync = userContext
    ? !userContext.isSessionLoading && userContext.hasAccess
    : true;
  const canSyncRef = useRef(canSync);
  canSyncRef.current = canSync;

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [hasUpdateReady, setHasUpdateReady] = useState(false);
  const [outboxStatus, setOutboxStatus] = useState<OutboxStatusSummary>(() =>
    getOutboxStatusSummary(),
  );

  const updateToastIdRef = useRef<string | null>(null);
  const updateRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const offlineToastIdRef = useRef<string | null>(null);

  // Service worker: watch for updates
  useEffect(() => {
    let swContainer: ServiceWorkerContainer | undefined;
    try {
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        swContainer = navigator.serviceWorker;
      }
    } catch {
      return;
    }
    if (!swContainer) return;

    let isMounted = true;
    let hasReloaded = false;

    const showUpdateToast = (reg: ServiceWorkerRegistration) => {
      setHasUpdateReady(true);
      if (updateToastIdRef.current) dismissToast(updateToastIdRef.current);
      updateRegistrationRef.current = reg;
      updateToastIdRef.current = showToast({
        type: "info",
        message: "A newer app version is ready.",
        persistent: true,
        actionLabel: "Refresh",
        onAction: () => reg.waiting?.postMessage({ type: "SKIP_WAITING" }),
      });
    };

    const watchRegistration = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) showUpdateToast(reg);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          try {
            if (sw.state === "installed" && swContainer?.controller) {
              showUpdateToast(reg);
            }
          } catch {
            // Ignore restricted serviceWorker access
          }
        });
      });
    };

    try {
      swContainer.ready
        .then((reg) => {
          if (isMounted) watchRegistration(reg);
        })
        .catch(() => undefined);
    } catch {
      return;
    }

    const onControllerChange = () => {
      if (hasReloaded) return;
      hasReloaded = true;
      setHasUpdateReady(false);
      window.location.reload();
    };

    try {
      swContainer.addEventListener("controllerchange", onControllerChange);
    } catch {
      return;
    }
    return () => {
      isMounted = false;
      try {
        swContainer?.removeEventListener("controllerchange", onControllerChange);
      } catch {
        // Ignore restricted serviceWorker access
      }
    };
  }, [dismissToast, showToast]);

  // Online / offline
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOffline = () => {
      setIsOnline(false);
      document.documentElement.classList.add("app-offline");
      if (offlineToastIdRef.current) dismissToast(offlineToastIdRef.current);
      offlineToastIdRef.current = showToast({
        type: "error",
        message:
          "You are offline. Saved app screens still work, but sync is paused.",
        persistent: true,
      });
    };

    const handleOnline = () => {
      setIsOnline(true);
      document.documentElement.classList.remove("app-offline");
      if (offlineToastIdRef.current) {
        dismissToast(offlineToastIdRef.current);
        offlineToastIdRef.current = null;
      }
      if (canSyncRef.current) {
        void flushPendingSync()
          .then(setOutboxStatus)
          .catch(() => undefined);
      }
      updateRegistrationRef.current?.update().catch(() => undefined);
      showToast({
        type: "success",
        message: "Back online. Sync and update checks have resumed.",
      });
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    if (!navigator.onLine) handleOffline();
    else document.documentElement.classList.remove("app-offline");

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [dismissToast, showToast]);

  // Outbox sync polling
  useEffect(() => {
    if (typeof window === "undefined") return;

    const applyStatus = () => setOutboxStatus(getOutboxStatusSummary());
    const onEvent = (e: Event) =>
      setOutboxStatus(
        (e as CustomEvent<OutboxStatusSummary>).detail ??
          getOutboxStatusSummary(),
      );
    const onVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        if (canSyncRef.current) {
          void flushPendingSync()
            .then(setOutboxStatus)
            .catch(() => undefined);
        }
        updateRegistrationRef.current?.update().catch(() => undefined);
      }
    };

    applyStatus();
    window.addEventListener(syncOutboxStatusEvent, onEvent as EventListener);
    window.addEventListener("focus", onVisibility);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(() => {
      if (navigator.onLine && canSyncRef.current)
        void flushPendingSync()
          .then(setOutboxStatus)
          .catch(() => undefined);
    }, 45_000);

    return () => {
      window.removeEventListener(
        syncOutboxStatusEvent,
        onEvent as EventListener,
      );
      window.removeEventListener("focus", onVisibility);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, []);

  const handleApplyUpdate = useCallback(() => {
    setHasUpdateReady(false);
    updateRegistrationRef.current?.waiting?.postMessage({
      type: "SKIP_WAITING",
    });
  }, []);

  const handleRetryPendingSync = useCallback(() => {
    void flushPendingSync()
      .then((nextStatus) => {
        setOutboxStatus(nextStatus);
        if (nextStatus.pendingCount === 0 && nextStatus.blockedCount === 0) {
          showToast({
            type: "success",
            message: "All pending changes are synced.",
          });
        }
      })
      .catch(() => undefined);
  }, [showToast]);

  const handleInstallApp = useCallback(() => {
    openInstallDialog();
  }, [openInstallDialog]);

  return {
    isOnline,
    isStandalone,
    canInstallApp: canInstall,
    hasUpdateReady,
    outboxStatus,
    handleApplyUpdate,
    handleRetryPendingSync,
    handleInstallApp,
  };
}
