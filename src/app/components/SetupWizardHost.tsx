import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { useAuth } from "../contexts/AuthContext";
import { useEditMode } from "../contexts/EditModeContext";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import { useTheme } from "../contexts/ThemeContext";
import { brandingFromSetup } from "../lib/branding";
import { brandingPreviewActive, brandingPreviewScene, brandingPreviewState } from "../lib/brandingPreview";
import { listDocComponentsForSearch } from "../lib/api";
import {
  FIGMA_IMPORT_AFTER_SETUP_KEY,
  SETUP_DISMISS_SESSION_KEY,
  finishSetup,
  isSetupPreviewRequest,
  isWorkspaceInitialized,
  previewStepFromSearch,
  readSessionFlag,
  shouldAutoTriggerSetup,
  writeSessionFlag,
  type SetupFormState,
} from "../lib/workspaceSetup";
import { SetupWizardDialog } from "./SetupWizardDialog";

interface SetupWizardContextValue {
  openWizard: (options?: { rerun?: boolean }) => void;
}

const SetupWizardContext = createContext<SetupWizardContextValue>({
  openWizard: () => {},
});

export function useSetupWizard() {
  return useContext(SetupWizardContext);
}

export function SetupWizardHost({ children }: { children?: ReactNode }) {
  const { isAdmin, loading: authLoading } = useAuth();
  const { loading: docLoading, getDocState, replaceDocState } = useEditMode();
  const { saveBranding } = useSiteSettings();
  const { setChoice } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [rerun, setRerun] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState(0);
  const [importsReady, setImportsReady] = useState(false);
  const [dismissed, setDismissed] = useState(() => readSessionFlag(SETUP_DISMISS_SESSION_KEY));

  const preview = typeof window !== "undefined" && isSetupPreviewRequest(
    location.search,
    window.location.hostname,
    import.meta.env.DEV,
  );
  const brandingPreview = brandingPreviewActive() && brandingPreviewScene(location.search) === "wizard";

  useEffect(() => {
    let cancelled = false;
    listDocComponentsForSearch()
      .then(rows => { if (!cancelled) setImportedCount(rows.length); })
      .catch(() => { if (!cancelled) setImportedCount(0); })
      .finally(() => { if (!cancelled) setImportsReady(true); });
    return () => { cancelled = true; };
  }, []);

  const initialized = isWorkspaceInitialized(getDocState(), importedCount);

  useEffect(() => {
    if (!preview && !brandingPreview) return;
    setRerun(false);
    setOpen(true);
  }, [preview, brandingPreview]);

  useEffect(() => {
    if (preview) return;
    if (brandingPreviewActive() && !brandingPreview) return;
    if (!importsReady) return;
    if (!shouldAutoTriggerSetup({
      isAdmin,
      authLoading,
      docLoading,
      initialized,
      dismissedThisSession: dismissed,
    })) return;
    setRerun(false);
    setOpen(true);
  }, [preview, brandingPreview, importsReady, isAdmin, authLoading, docLoading, initialized, dismissed]);

  const closeWizard = useCallback(() => {
    setOpen(false);
    setError(null);
    setBusy(false);
    if (!preview && !brandingPreview) {
      writeSessionFlag(SETUP_DISMISS_SESSION_KEY, true);
      setDismissed(true);
    }
  }, [preview, brandingPreview]);

  const openWizard = useCallback((options?: { rerun?: boolean }) => {
    setError(null);
    setRerun(options?.rerun === true || isWorkspaceInitialized(getDocState(), importedCount));
    setOpen(true);
  }, [getDocState, importedCount]);

  const handleFinish = useCallback(async (form: SetupFormState) => {
    const result = finishSetup({
      form,
      current: getDocState(),
      systems: DESIGN_SYSTEMS,
    });
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!preview && !brandingPreview) {
        await replaceDocState(result.state);
        await saveBranding(brandingFromSetup(result.branding));
      }
      setChoice(result.theme);
      writeSessionFlag(SETUP_DISMISS_SESSION_KEY, true);
      setDismissed(true);
      setOpen(false);
      if (result.openFigmaImport) {
        writeSessionFlag(FIGMA_IMPORT_AFTER_SETUP_KEY, true);
        window.dispatchEvent(new Event("ds:open-figma-import"));
      }
      navigate(result.overviewPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save workspace setup.");
    } finally {
      setBusy(false);
    }
  }, [brandingPreview, getDocState, navigate, preview, replaceDocState, saveBranding, setChoice]);

  const previewStep = preview ? previewStepFromSearch(location.search) : null;
  const initialForm = useMemo(
    () => {
      if (brandingPreview) {
        const previewBranding = brandingPreviewState("wizard");
        return { step: 2 as const, name: previewBranding.name, icon: previewBranding.icon, version: previewBranding.version };
      }
      return previewStep ? { step: previewStep } : undefined;
    },
    [brandingPreview, previewStep],
  );

  const value = useMemo(() => ({ openWizard }), [openWizard]);

  return (
    <SetupWizardContext.Provider value={value}>
      {children}
      <SetupWizardDialog
        open={open}
        rerun={rerun}
        systems={DESIGN_SYSTEMS}
        initialForm={initialForm}
        busy={busy}
        error={error}
        onClose={closeWizard}
        onFinish={form => { void handleFinish(form); }}
      />
    </SetupWizardContext.Provider>
  );
}
