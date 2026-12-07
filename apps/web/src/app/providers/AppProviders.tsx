import React, { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
