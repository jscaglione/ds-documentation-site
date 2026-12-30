import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import {
  aiAssistStatus as fetchAiAssistStatus,
  loadAiAssistSettings,
  loadDocState,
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
import {
  BRANDING_KEY,
  DEFAULT_BRANDING,
  legacyWorkspaceName,
  isUploadBrandIcon,
  parseBrandIcon,
  parseBranding,
  readBrandingCache,
  resolveBranding,
  serializeBranding,
  writeBrandingCache,
  type Branding,
} from "../lib/branding";
import { cleanupReplacedBrandIcon } from "../lib/brandingStorage";
import {
  brandingPreviewActive,
  brandingPreviewScene,
  brandingPreviewState,
} from "../lib/brandingPreview";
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
  /** Resolved name and icon. Always a usable default, including while loading. */
  branding: Branding;
  brandingLoaded: boolean;
  saveBranding: (branding: Branding) => Promise<void>;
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
  branding: DEFAULT_BRANDING,
  brandingLoaded: false,
  saveBranding: async () => {},
});

let storybookUrlRequest: Promise<string | null> | null = null;
let brandingRequest: Promise<Branding> | null = null;

function readStorybookUrl(): Promise<string | null> {
  if (!storybookUrlRequest) {
    storybookUrlRequest = loadSiteSetting(STORYBOOK_URL_KEY);
  }
  return storybookUrlRequest;
}

export async function loadResolvedBranding(): Promise<Branding> {
  try {
    const raw = await loadSiteSetting(BRANDING_KEY);
    const stored = parseBranding(raw);
    if (stored) return resolveBranding({ stored });
    let legacyName: string | null = null;
    try {
      const doc = await loadDocState();
      legacyName = legacyWorkspaceName(doc.edits);
    } catch {
      legacyName = null;
    }
    return resolveBranding({ stored: null, legacyName });
  } catch {
    return resolveBranding({});
  }
}

function readBranding(): Promise<Branding> {
  if (!brandingRequest) {
    brandingRequest = loadResolvedBranding();
  }
  return brandingRequest;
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

function initialBranding(): Branding {
  if (brandingPreviewActive() && typeof window !== "undefined") {
    return brandingPreviewState(brandingPreviewScene(window.location.search));
  }
  return readBrandingCache() ?? DEFAULT_BRANDING;
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [storybookUrl, setStorybookUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [aiAssist, setAiAssist] = useState<AiAssistSettings>(DEFAULT_AI_ASSIST_SETTINGS);
  const [assistStatus, setAssistStatus] = useState<AiAssistStatus>(dormantStatus);
  const [branding, setBranding] = useState<Branding>(initialBranding);
  const [brandingLoaded, setBrandingLoaded] = useState(!isSupabaseConfigured);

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

  useEffect(() => {
    let cancelled = false;
    if (brandingPreviewActive() && typeof window !== "undefined") {
      setBranding(brandingPreviewState(brandingPreviewScene(window.location.search)));
      setBrandingLoaded(true);
      return;
    }
    if (!isSupabaseConfigured) {
      setBranding(current => current ?? DEFAULT_BRANDING);
      setBrandingLoaded(true);
      return;
    }
    readBranding().then(value => {
      if (cancelled) return;
      setBranding(value);
      writeBrandingCache(value);
      setBrandingLoaded(true);
    }).catch(() => {
      if (cancelled) return;
      setBranding(current => current ?? DEFAULT_BRANDING);
      setBrandingLoaded(true);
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

  const saveAiAssist = useCallback(async (settings: AiAssistSettings) => {
    await saveAiAssistSettings(settings);
    setAiAssist(settings);
    await refreshAiAssistStatus();
  }, [refreshAiAssistStatus]);

  const saveBranding = useCallback(async (next: Branding) => {
    const resolved = resolveBranding({ stored: next });
    const previous = parseBrandIcon(branding.icon);
    if (brandingPreviewActive()) {
      brandingRequest = Promise.resolve(resolved);
      setBranding(resolved);
      setBrandingLoaded(true);
      return;
    }
    await saveSiteSetting(BRANDING_KEY, serializeBranding(resolved));
    brandingRequest = Promise.resolve(resolved);
    setBranding(resolved);
    writeBrandingCache(resolved);
    setBrandingLoaded(true);
    if (isUploadBrandIcon(previous)) {
      await cleanupReplacedBrandIcon(previous.path, resolved.icon);
    }
  }, [branding.icon]);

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
      branding,
      brandingLoaded,
      saveBranding,
    }),
    [storybookUrl, resolvedOrigin, loaded, saveStorybookUrl, aiAssist, assistStatus, saveAiAssist, refreshAiAssistStatus, branding, brandingLoaded, saveBranding],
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
