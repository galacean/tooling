import { createContext, useContext, useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { DocsRoot } from './root';
import { createPreferenceStorage } from '../preferences';

export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  change: (mode: ThemeMode) => void;
  persist: (key: string, value: string) => boolean;
  storageError: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  themeStorageKey,
  children,
  layout = 'embedded',
  locale,
  style,
}: {
  themeStorageKey: string;
  children: ReactNode;
  layout?: 'embedded' | 'site';
  locale?: string;
  style?: CSSProperties;
}) {
  const [preferences] = useState(() => createPreferenceStorage());
  const [preference, setPreference] = useState<{
    mode: ThemeMode;
    failed: boolean;
  }>(() => {
    const result = preferences.read(themeStorageKey);
    const mode =
      result.value === 'dark' || result.value === 'light'
        ? result.value
        : 'system';

    return {
      mode,
      failed:
        result.failed ||
        (result.value !== null &&
          !['light', 'dark', 'system'].includes(result.value)),
    };
  });
  const { mode, failed: storageError } = preference;
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const resolved = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setSystemDark(media.matches);

    media.addEventListener('change', listener);

    return () => media.removeEventListener('change', listener);
  }, []);
  const persist = (key: string, value: string) => {
    const succeeded = preferences.write(key, value);

    setPreference(current => ({ ...current, failed: !succeeded }));

    return succeeded;
  };
  const change = (value: ThemeMode) => {
    persist(themeStorageKey, value);
    setPreference(current => ({ ...current, mode: value }));
  };

  return (
    <ThemeContext
      value={{ mode, resolved, change, persist, storageError }}
    >
      <DocsRoot style={style} theme={resolved} layout={layout} {...(locale === undefined ? {} : { lang: locale })}>{children}</DocsRoot>
    </ThemeContext>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);

  if (value === null) {
    throw new Error('Theme provider is missing');
  }

  return value;
}
