import { startTransition, useCallback, useEffect, useState } from "react";
import { readHashMainTab, type MainTab } from "@/app/appRuntime";
import { preloadWorkspaceTab } from "@/app/featureModals";
import { runWithViewTransition } from "@/utils";

export interface UseAppTabNavigationOptions {
  initialTab: MainTab;
  prefersReducedMotion: boolean;
  isMobile: boolean;
  onTabSwitch?: () => void;
}

export interface UseAppTabNavigationResult {
  activeTab: MainTab;
  handleTabChange: (tab: MainTab) => void;
}

export function useAppTabNavigation({
  initialTab,
  prefersReducedMotion,
  isMobile,
  onTabSwitch,
}: UseAppTabNavigationOptions): UseAppTabNavigationResult {
  const [activeTab, setActiveTab] = useState<MainTab>(initialTab);

  const handleTabChange = useCallback(
    (tab: MainTab) => {
      const nextTab = tab;
      if (nextTab === activeTab) {
        return;
      }

      onTabSwitch?.();
      void preloadWorkspaceTab(nextTab);

      runWithViewTransition(() => {
        startTransition(() => {
          setActiveTab(nextTab);
          window.requestAnimationFrame(() => {
            document
              .getElementById("main-content")
              ?.focus({ preventScroll: true });
          });
        });
      }, prefersReducedMotion || isMobile);
    },
    [activeTab, isMobile, onTabSwitch, prefersReducedMotion],
  );

  useEffect(() => {
    const hashTab = readHashMainTab();
    if (hashTab !== activeTab) {
      window.history.replaceState(null, "", `#${activeTab}`);
    }
  }, [activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      const tab = readHashMainTab();
      if (tab) {
        handleTabChange(tab);
      }
    };

    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [handleTabChange]);

  return { activeTab, handleTabChange };
}
