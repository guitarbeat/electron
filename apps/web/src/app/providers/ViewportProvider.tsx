/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { mediaBreakpoints, useMediaQuery } from "@/hooks/ui/useMediaQuery";
import { isTelevisionRuntime } from "../appRuntime";

export interface ViewportContextValue {
  isMobile: boolean;
  isTv: boolean;
  isSilkBrowser: boolean;
}

export const ViewportContext = createContext<ViewportContextValue | null>(null);

export const ViewportProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const isMobile = useMediaQuery(mediaBreakpoints.sm);

  const isSilkBrowser = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return /Silk|Kindle|FireTV|AFTS|AFTB|AmazonWebAppPlatform/i.test(
      navigator.userAgent,
    );
  }, []);

  const isTv = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return (
      isSilkBrowser ||
      isTelevisionRuntime(navigator.userAgent, window.location.search)
    );
  }, [isSilkBrowser]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (isTv) {
      root.classList.add("is-tv-runtime");
    } else {
      root.classList.remove("is-tv-runtime");
    }

    if (isSilkBrowser) {
      root.classList.add("is-silk-browser");
    } else {
      root.classList.remove("is-silk-browser");
    }
  }, [isTv, isSilkBrowser]);

  const value = useMemo(
    () => ({ isMobile, isTv, isSilkBrowser }),
    [isMobile, isTv, isSilkBrowser],
  );

  return (
    <ViewportContext.Provider value={value}>
      {children}
    </ViewportContext.Provider>
  );
};

export function useViewport(): ViewportContextValue {
  const ctx = useContext(ViewportContext);
  if (!ctx) {
    throw new Error("useViewport must be used within ViewportProvider");
  }
  return ctx;
}
