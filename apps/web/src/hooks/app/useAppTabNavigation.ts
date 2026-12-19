import { startTransition, useCallback, useEffect, useState } from "react";
import { readHashMainTab, type MainTab } from "@/app/appRuntime";
import { preloadWorkspaceTab } from "@/app/featureModals";
import {
  getWorkspaceTabDirection,
  type WorkspaceSlideDirection,
} from "@/app/workspaceTransition";

export interface UseAppTabNavigationOptions {
  initialTab: MainTab;
  prefersReducedMotion?: boolean;
  isMobile?: boolean;
  onTabSwitch?: () => void;
}

export interface UseAppTabNavigationResult {
  activeTab: MainTab;
  tabDirection: WorkspaceSlideDirection;
  handleTabChange: (tab: MainTab) => void;
}

export function useAppTabNavigation(
  options: UseAppTabNavigationOptions,
): UseAppTabNavigationResult {
  const { initialTab, onTabSwitch } = options;
  const [activeTab, setActiveTab] = useState<MainTab>(initialTab);
  const [tabDirection, setTabDirection] = useState<WorkspaceSlideDirection>(1);

  const handleTabChange = useCallback(
    (tab: MainTab) => {
      const nextTab = tab;
      if (nextTab === activeTab) {
        return;
      }

      const nextDirection = getWorkspaceTabDirection(activeTab, nextTab);
      onTabSwitch?.();
      void preloadWorkspaceTab(nextTab);

      startTransition(() => {
        setTabDirection(nextDirection);
        setActiveTab(nextTab);
        window.requestAnimationFrame(() => {
          document
            .getElementById("main-content")
            ?.focus({ preventScroll: true });
        });
      });
    },
    [activeTab, onTabSwitch],
  );

  useEffect(() => {
    const hashTab = readHashMainTab();
    if (hashTab !== activeTab) {
      try {
        window.history.replaceState(null, "", `#${activeTab}`);
      } catch {
        // Restricted or opaque-origin contexts may block history.replaceState
      }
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

  return { activeTab, tabDirection, handleTabChange };
}
