import React from "react";
import ReactDOM from "react-dom/client";
import "@total-typescript/ts-reset";
import { preloadCriticalAppModules } from "@/app/featureModals";
import { GlobalErrorBoundary } from "@/app/ErrorBoundaries";
import { applyTheme } from "@/theme/tokens";
import App from "./app/App";
import { OrbitLoader } from "@/components/ui";
import { BOOT_SPLASH_MAX_MS, dismissBootSplash } from "@/app/appRuntime";
import {
  matchesMediaQuery,
  removeStoredKey,
  writeStoredString,
} from "@/utils";

// Explicit local preview switch; mock=0 returns a previously seeded browser to real data.
if (import.meta.env.DEV) {
  const mockMode = new URLSearchParams(window.location.search).get("mock");
  if (mockMode === "1") writeStoredString("useMockData", "true");
  else if (mockMode === "0") removeStoredKey("useMockData");
}

applyTheme("movies");
void preloadCriticalAppModules();

const isStandalone =
  matchesMediaQuery("(display-mode: standalone)") ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

if (isStandalone) {
  document.documentElement.classList.add("app-standalone");
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <GlobalErrorBoundary
      moduleName="RootApplication"
      fallbackTitle="APPLICATION STARTUP FAULT"
      fallbackDescription="A critical error occurred while initializing the workspace. You can reboot the module or reload the page."
    >
      {import.meta.env.DEV && new URLSearchParams(window.location.search).get("previewLoader") === "1" ? <OrbitLoader fullViewport /> : <App />}
    </GlobalErrorBoundary>
  </React.StrictMode>,
);

// One loader from launch to wall: the boot screen stays until the collection is ready
// (or a short cap passes, e.g. on the sign-in screen), then fades into the app.
window.addEventListener("workspace-collection-ready", dismissBootSplash, { once: true });
if ((window as unknown as { __electronCollectionReady?: boolean }).__electronCollectionReady) {
  dismissBootSplash();
}
window.setTimeout(dismissBootSplash, BOOT_SPLASH_MAX_MS);

try {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          void registration.unregister();
        }
      })
      .catch(() => undefined);
  }
} catch {
  // Restricted browser or sandboxed iframe blocked serviceWorker access
}

try {
  if ("caches" in window) {
    window.caches
      .keys()
      .then((keys) => {
        for (const key of keys) {
          void window.caches.delete(key);
        }
      })
      .catch(() => undefined);
  }
} catch {
  // Restricted browser or sandboxed iframe blocked Cache API access
}
