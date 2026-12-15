import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { loadSiteSetting, saveSiteSetting, STORYBOOK_URL_KEY } from "../lib/api";
import { resolveStorybookOrigin } from "../lib/storybook";

interface SiteSettingsValue {
  /** Trimmed storybook_url from Supabase, or null when unset or unreadable. */
  storybookUrl: string | null;
  /** Site setting, then VITE_STORYBOOK_URL, then localhost in dev only. */
  resolvedOrigin: string;
  /** False until the first read settles. Embeds wait so they don't flash a false "not configured". */
  loaded: boolean;
  saveStorybookUrl: (value: string | null) => Promise<void>;
}

const SiteSettingsContext = createContext<SiteSettingsValue>({
  storybookUrl: null,
  resolvedOrigin: "",
  loaded: false,
  saveStorybookUrl: async () => {},
});

let storybookUrlRequest: Promise<string | null> | null = null;

function readStorybookUrl(): Promise<string | null> {
  if (!storybookUrlRequest) {
    storybookUrlRequest = loadSiteSetting(STORYBOOK_URL_KEY);
  }
  return storybookUrlRequest;
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [storybookUrl, setStorybookUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readStorybookUrl().then(value => {
      if (cancelled) return;
      setStorybookUrl(value);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveStorybookUrl = useCallback(async (value: string | null) => {
    await saveSiteSetting(STORYBOOK_URL_KEY, value);
    storybookUrlRequest = Promise.resolve(value);
    setStorybookUrl(value);
    setLoaded(true);
  }, []);

  const resolvedOrigin = useMemo(
    () => resolveStorybookOrigin(storybookUrl),
    [storybookUrl],
  );

  const value = useMemo(
    () => ({ storybookUrl, resolvedOrigin, loaded, saveStorybookUrl }),
    [storybookUrl, resolvedOrigin, loaded, saveStorybookUrl],
  );

  return (
    <SiteSettingsContext.Provider value={value}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
