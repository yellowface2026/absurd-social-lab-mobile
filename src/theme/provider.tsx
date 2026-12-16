import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { createStyles, themes, type Theme, type ThemeId } from './index';

type ThemeContextValue = {
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
  setTheme: (id: ThemeId) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function LabThemeProvider({ children, id, setTheme }: {
  children: ReactNode; id: ThemeId; setTheme: (id: ThemeId) => void;
}) {
  const theme = themes.find((option) => option.id === id) ?? themes[0];
  const styles = useMemo(() => createStyles(theme.colors), [theme]);

  return <ThemeContext.Provider value={{ theme, styles, setTheme }}>
    {children}
  </ThemeContext.Provider>;
}

export function useLabTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useLabTheme requires LabThemeProvider');
  return value;
}
