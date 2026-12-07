import React, { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StateClientError } from "@/services/state/types";
import type { ThemeName } from "@/theme/tokens";
import { TopFrameProvider } from "@/app/TopFramePanels";
import { ProfilePinProvider } from "./ProfilePinProvider";
import { PwaInstallProvider } from "./PwaInstallProvider";
import { ThemeProvider } from "./ThemeProvider";
import { ToastProvider } from "./ToastProvider";
import { UserProvider } from "./UserProvider";
import { ViewportProvider } from "./ViewportProvider";

export interface AppProvidersProps {
  children: ReactNode;
  themeName?: ThemeName;
}

const shouldRetryQuery = (failureCount: number, error: unknown): boolean => {
  if (failureCount >= 2) return false;
  if (error instanceof StateClientError) {
    if (
      error.code === "unauthorized" ||
      error.code === "conflict" ||
      error.code === "invalid" ||
      (error.status >= 400 && error.status < 500)
    ) {
      return false;
    }
  }
  return true;
};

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
            retry: shouldRetryQuery,
            retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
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
                  <ThemeProvider themeName={themeName}>
                    {children}
                  </ThemeProvider>
                </ViewportProvider>
              </PwaInstallProvider>
            </ToastProvider>
          </ProfilePinProvider>
        </UserProvider>
      </TopFrameProvider>
    </QueryClientProvider>
  );
};
