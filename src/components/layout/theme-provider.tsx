"use client";

import * as React from "react";

export type AppTheme = "light" | "blue" | "dark";

const STORAGE_KEY = "cod_erp_theme";

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
}

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
});

function applyThemeClass(theme: AppTheme) {
  const root = document.documentElement;
  root.classList.remove("theme-light", "theme-blue", "theme-dark", "dark");
  root.classList.add(`theme-${theme}`);
  if (theme === "dark") {
    root.classList.add("dark");
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<AppTheme>("light");

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as AppTheme | null;
      if (saved === "light" || saved === "blue" || saved === "dark") {
        setThemeState(saved);
        applyThemeClass(saved);
      } else {
        applyThemeClass("light");
      }
    } catch {
      applyThemeClass("light");
    }
  }, []);

  const setTheme = React.useCallback((next: AppTheme) => {
    setThemeState(next);
    applyThemeClass(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return React.useContext(ThemeContext);
}
