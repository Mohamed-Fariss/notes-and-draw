import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

function getSavedTheme(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// Follows the device's theme until the user picks one. A script in index.html
// sets the first value, so the page never flashes the wrong colors.
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (!getSavedTheme()) setTheme(systemDark.matches ? 'dark' : 'light');
    };
    systemDark.addEventListener('change', handleChange);
    return () => systemDark.removeEventListener('change', handleChange);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice then lasts until the app is closed
    }
  };

  return { theme, toggleTheme };
}
