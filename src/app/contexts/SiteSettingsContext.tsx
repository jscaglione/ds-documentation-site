import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import {
  aiAssistStatus as fetchAiAssistStatus,
  loadAiAssistSettings,
  loadSiteSetting,
  saveAiAssistSettings,
  saveSiteSetting,
  STORYBOOK_URL_KEY,
} from "../lib/api";
import {
  DEFAULT_AI_ASSIST_SETTINGS,
  primaryModel,
  type AiAssistSettings,
  type AiAssistStatus,
} from "../lib/aiAssist";
import { resolveStorybookOrigin } from "../lib/storybook";
import { isSupabaseConfigured } from "../lib/supabase";

interface SiteSettingsValue {
  /** Trimmed storybook_url from Supabase, or null when unset or unreadable. */
  storybookUrl: string | null;
  /** Site setting, then VITE_STORYBOOK_URL, then localhost in dev only. */
  resolvedOrigin: string;
  /** False until the first read settles. Embeds wait so they don't flash a false "not configured". */
  loaded: boolean;
  saveStorybookUrl: (value: string | null) => Promise<void>;
  aiAssist: AiAssistSettings;
  aiAssistStatus: AiAssistStatus;
  saveAiAssist: (settings: AiAssistSettings) => Promise<void>;
  refreshAiAssistStatus: () => Promise<void>;
}

const dormantStatus: AiAssistStatus = {
  enabled: false,
  provider: DEFAULT_AI_ASSIST_SETTINGS.primaryProvider,
  model: primaryModel(DEFAULT_AI_ASSIST_SETTINGS),
  configured: false,
  ready: false,
};

export const SiteSettingsContext = createContext<SiteSettingsValue>({
  storybookUrl: null,
  resolvedOrigin: "",
  loaded: false,
  saveStorybookUrl: async () => {},
  aiAssist: DEFAULT_AI_ASSIST_SETTINGS,
  aiAssistStatus: dormantStatus,
  saveAiAssist: async () => {},
  refreshAiAssistStatus: async () => {},
});

let storybookUrlRequest: Promise<string | null> | null = null;

function readStorybookUrl(): Promise<string | null> {
  if (!storybookUrlRequest) {
    storybookUrlRequest = loadSiteSetting(STORYBOOK_URL_KEY);
  }
  return storybookUrlRequest;
}

function statusFromSettings(settings: AiAssistSettings, configured = false): AiAssistStatus {
  return {
    enabled: settings.enabled,
    provider: settings.primaryProvider,
    model: primaryModel(settings),
    configured,
    ready: settings.enabled && configured,
  };
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [storybookUrl, setStorybookUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [aiAssist, setAiAssist] = useState<AiAssistSettings>(DEFAULT_AI_ASSIST_SETTINGS);
  const [assistStatus, setAssistStatus] = useState<AiAssistStatus>(dormantStatus);

  const refreshAiAssistStatus = useCallback(async () => {
    const settings = await loadAiAssistSettings();
    setAiAssist(settings);
    if (!isSupabaseConfigured) {
      setAssistStatus(statusFromSettings(settings, false));
      return;
    }
    try {
      const remote = await fetchAiAssistStatus();
      setAssistStatus({
        enabled: remote.enabled === true,
        provider: remote.provider === "openai" ? "openai" : "anthropic",
        model: remote.model || primaryModel(settings),
        configured: remote.configured === true,
        ready: remote.ready === true,
      });
    } catch {
      setAssistStatus(statusFromSettings(settings, false));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    readStorybookUrl().then(value => {
      if (cancelled) return;
      setStorybookUrl(value);
      setLoaded(true);
    });
    void refreshAiAssistStatus();
    return () => {
      cancelled = true;
    };
  }, [refreshAiAssistStatus]);

  const saveStorybookUrl = useCallback(async (value: string | null) => {
    await saveSiteSetting(STORYBOOK_URL_KEY, value);
    storybookUrlRequest = Promise.resolve(value);
    setStorybookUrl(value);
    setLoaded(true);
  }, []);

  const saveAiAssist = useCallback(async (settings: AiAssistSettings) => {
    await saveAiAssistSettings(settings);
    setAiAssist(settings);
    await refreshAiAssistStatus();
  }, [refreshAiAssistStatus]);

  const resolvedOrigin = useMemo(
    () => resolveStorybookOrigin(storybookUrl),
    [storybookUrl],
  );

  const value = useMemo(
    () => ({
      storybookUrl,
      resolvedOrigin,
      loaded,
      saveStorybookUrl,
      aiAssist,
      aiAssistStatus: assistStatus,
      saveAiAssist,
      refreshAiAssistStatus,
    }),
    [storybookUrl, resolvedOrigin, loaded, saveStorybookUrl, aiAssist, assistStatus, saveAiAssist, refreshAiAssistStatus],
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
