import { useCallback, useSyncExternalStore } from "react";
import { matchesMediaQuery, subscribeMediaQuery } from "@/utils";

export const PHONE_LANDSCAPE_QUERY =
  "(orientation: landscape) and (max-height: 500px) and (max-width: 1024px)";

export const COMPACT_VIEWPORT_QUERY = `(max-width: 640px), ${PHONE_LANDSCAPE_QUERY}`;
export const TABLET_MID_QUERY = `(max-width: 768px), ${PHONE_LANDSCAPE_QUERY}`;

export const mediaBreakpoints = {
  sm: "(max-width: 640px)",
  md: "(max-width: 768px)",
  lg: "(max-width: 1024px)",
  xl: "(max-width: 1280px)",
  phoneLandscape: PHONE_LANDSCAPE_QUERY,
  tablet: "(min-width: 641px) and (max-width: 1024px)",
  tabletOrCompact: TABLET_MID_QUERY,
  mobile: COMPACT_VIEWPORT_QUERY,
  mobileChrome: COMPACT_VIEWPORT_QUERY,
} as const;

export function isMobileViewportDimensions(
  width: number,
  height: number,
): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width <= 640) return true;
  return width > height && height <= 500 && width <= 1024;
}

export const useMediaQuery = (query: string): boolean => {
  const subscribe = useCallback(
    (callback: () => void) => subscribeMediaQuery(query, callback),
    [query],
  );

  const getSnapshot = () => matchesMediaQuery(query);
  const getServerSnapshot = () => false;

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
};
