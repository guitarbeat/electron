/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import {
  applyTheme,
  getAppTheme,
  type AppThemeDefinition,
  type ThemeName,
} from "@/theme/tokens";

export interface ThemeContextValue {
  currentTheme: ThemeName;
  theme: AppThemeDefinition;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export const useTheme = (): ThemeContextValue => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
};

/** Semantic palette for the active workspace tab. */
export const useThemeColors = () => {
  const { theme } = useTheme();
  return theme.semantic;
};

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
