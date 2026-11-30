import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { DARK, type Theme } from "@morse/ui/theme";

const ThemeContext = createContext<Theme>(DARK);

/** The resolved theme, available to every terminal component. */
export function ThemeProvider({
  theme,
  children,
}: {
  theme: Theme;
  children: ReactNode;
}): ReactNode {
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
