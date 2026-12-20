import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setDesignSystems } from "../../design-systems/catalog";
import type { DesignSystem } from "../../design-systems/createDesignSystem";
import { loadSiteSetting, saveSiteSetting } from "../lib/api";
import {
  MAIN_NAVIGATION_KEY,
  defaultMainNavigation,
  resolveMainNavigation,
  serializeMainNavigation,
  type MainNavigationConfig,
} from "../lib/mainNavigation";
import { resolveNavigation, type ResolvedNavigation } from "../lib/resolveNavigation";
import { isSupabaseConfigured } from "../lib/supabase";

interface MainNavigationValue {
  config: MainNavigationConfig;
  resolved: ResolvedNavigation;
  visibleSystems: DesignSystem[];
  allSystems: DesignSystem[];
  loaded: boolean;
  saving: boolean;
  error: string | null;
  saveConfig: (config: MainNavigationConfig) => Promise<void>;
}

const fallbackResolved = resolveNavigation(defaultMainNavigation());

export const MainNavigationContext = createContext<MainNavigationValue>({
  config: fallbackResolved.config,
  resolved: fallbackResolved,
  visibleSystems: fallbackResolved.visible,
  allSystems: fallbackResolved.all,
  loaded: false,
  saving: false,
  error: null,
  saveConfig: async () => {},
});

function applyResolved(resolved: ResolvedNavigation) {
  setDesignSystems(resolved.visible, resolved.all);
}

applyResolved(fallbackResolved);

export function MainNavigationProvider({ children }: { children: ReactNode }) {
  const [resolved, setResolved] = useState<ResolvedNavigation>(fallbackResolved);
  const [loaded, setLoaded] = useState(!isSupabaseConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured) {
      applyResolved(fallbackResolved);
      setResolved(fallbackResolved);
      setLoaded(true);
      return;
    }
    loadSiteSetting(MAIN_NAVIGATION_KEY).then(raw => {
      if (cancelled) return;
      const next = resolveNavigation(resolveMainNavigation(raw));
      applyResolved(next);
      setResolved(next);
      setLoaded(true);
    }).catch(() => {
      if (cancelled) return;
      applyResolved(fallbackResolved);
      setResolved(fallbackResolved);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveConfig = useCallback(async (config: MainNavigationConfig) => {
    setSaving(true);
    setError(null);
    try {
      await saveSiteSetting(MAIN_NAVIGATION_KEY, serializeMainNavigation(config));
      const next = resolveNavigation(config);
      applyResolved(next);
      setResolved(next);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save navigation.";
      setError(message);
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  const value = useMemo<MainNavigationValue>(
    () => ({
      config: resolved.config,
      resolved,
      visibleSystems: resolved.visible,
      allSystems: resolved.all,
      loaded,
      saving,
      error,
      saveConfig,
    }),
    [resolved, loaded, saving, error, saveConfig],
  );

  return (
    <MainNavigationContext.Provider value={value}>
      {children}
    </MainNavigationContext.Provider>
  );
}

export function useMainNavigation() {
  return useContext(MainNavigationContext);
}
