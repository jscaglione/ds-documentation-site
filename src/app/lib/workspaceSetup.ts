import type { AddedNavItem, FigmaBlock, StorybookBlock } from "../contexts/EditModeContext";
import type { ThemeChoice } from "./theme";
import { parseThemeChoice } from "./theme";
import { hiddenNavKey } from "./navDeletion";

/** Keys stored in `doc_state.edits`. No schema change is required. */
export const WORKSPACE_SETUP_COMPLETE_KEY = "workspace-setup-complete";
export const WORKSPACE_NAME_KEY = "workspace-name";
export const WORKSPACE_THEME_KEY = "workspace-default-theme";
export const WORKSPACE_TEMPLATE_KEY = "workspace-template";

export const WORKSPACE_SETUP_KEYS = new Set([
  WORKSPACE_SETUP_COMPLETE_KEY,
  WORKSPACE_NAME_KEY,
  WORKSPACE_THEME_KEY,
  WORKSPACE_TEMPLATE_KEY,
]);

export const DEFAULT_WORKSPACE_NAME = "Design System";
export const WORKSPACE_NAME_MAX = 60;

export type SetupTemplate = "blank" | "starter";
export type SetupStep = 1 | 2 | 3;

export const FIGMA_IMPORT_AFTER_SETUP_KEY = "ds-open-figma-import";
export const SETUP_DISMISS_SESSION_KEY = "ds-setup-wizard-dismissed";

export interface WorkspaceDocState {
  edits: Record<string, string>;
  hiddenToc: string[];
  hiddenNav: string[];
  addedNav: AddedNavItem[];
  figmaBlocks: FigmaBlock[];
  storybookBlocks: StorybookBlock[];
}

export interface SetupNavItem {
  label: string;
  path: string;
}

export interface SetupNavSection {
  title: string;
  items: SetupNavItem[];
}

export interface SetupFormState {
  step: SetupStep;
  template: SetupTemplate;
  name: string;
  theme: ThemeChoice;
  openFigmaImport: boolean;
  nameError: string | null;
}

export interface SetupFinishResult {
  state: WorkspaceDocState;
  theme: ThemeChoice;
  openFigmaImport: boolean;
  overviewPath: string;
}

export interface NavSystem {
  id: string;
  nav: { title: string; items: { label: string; path: string }[] }[];
}

const STARTER_WEB_PATHS = new Set([
  "/",
  "/getting-started/installation",
  "/getting-started/theming",
  "/foundations/colors",
  "/foundations/typography",
  "/foundations/spacing",
  "/changelog",
]);

export function defaultSetupForm(): SetupFormState {
  return {
    step: 1,
    template: "starter",
    name: DEFAULT_WORKSPACE_NAME,
    theme: "system",
    openFigmaImport: false,
    nameError: null,
  };
}

export function isSetupComplete(edits: Record<string, string> | undefined): boolean {
  return edits?.[WORKSPACE_SETUP_COMPLETE_KEY] === "1";
}

export function workspaceNameFromEdits(edits: Record<string, string> | undefined): string {
  const name = edits?.[WORKSPACE_NAME_KEY]?.trim();
  return name || "DS Docs";
}

export function workspaceThemeFromEdits(edits: Record<string, string> | undefined): ThemeChoice {
  return parseThemeChoice(edits?.[WORKSPACE_THEME_KEY]);
}

function contentEdits(edits: Record<string, string>): string[] {
  return Object.keys(edits).filter(key => !WORKSPACE_SETUP_KEYS.has(key));
}

/**
 * A workspace is uninitialized only when the setup-complete flag is missing
 * and nobody has saved edits, nav changes, drafts, embeds, or imported components.
 * Existing populated sites stay initialized even without the flag.
 */
export function isWorkspaceInitialized(
  state: Pick<WorkspaceDocState, "edits" | "hiddenToc" | "hiddenNav" | "addedNav" | "figmaBlocks" | "storybookBlocks">,
  importedComponentCount = 0,
): boolean {
  if (isSetupComplete(state.edits)) return true;
  if (contentEdits(state.edits ?? {}).length > 0) return true;
  if ((state.hiddenNav?.length ?? 0) > 0) return true;
  if ((state.addedNav?.length ?? 0) > 0) return true;
  if ((state.hiddenToc?.length ?? 0) > 0) return true;
  if ((state.figmaBlocks?.length ?? 0) > 0) return true;
  if ((state.storybookBlocks?.length ?? 0) > 0) return true;
  if (importedComponentCount > 0) return true;
  return false;
}

export function shouldAutoTriggerSetup(input: {
  isAdmin: boolean;
  authLoading: boolean;
  docLoading: boolean;
  initialized: boolean;
  dismissedThisSession: boolean;
}): boolean {
  if (input.authLoading || input.docLoading) return false;
  if (!input.isAdmin) return false;
  if (input.initialized) return false;
  if (input.dismissedThisSession) return false;
  return true;
}

export function validateWorkspaceName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a design system name.";
  if (trimmed.length < 2) return "Use at least 2 characters.";
  if (trimmed.length > WORKSPACE_NAME_MAX) return `Use ${WORKSPACE_NAME_MAX} characters or fewer.`;
  return null;
}

export function wizardNext(form: SetupFormState): SetupFormState {
  if (form.step === 1) return { ...form, step: 2, nameError: null };
  if (form.step === 2) {
    const nameError = validateWorkspaceName(form.name);
    if (nameError) return { ...form, nameError };
    return { ...form, step: 3, nameError: null, name: form.name.trim() };
  }
  return form;
}

export function wizardBack(form: SetupFormState): SetupFormState {
  if (form.step === 3) return { ...form, step: 2, nameError: null };
  if (form.step === 2) return { ...form, step: 1, nameError: null };
  return form;
}

function webSystem(systems: NavSystem[]): NavSystem | undefined {
  return systems.find(system => system.id === "web") ?? systems[0];
}

function keepPathsForTemplate(template: SetupTemplate): Set<string> {
  if (template === "blank") return new Set(["/"]);
  return STARTER_WEB_PATHS;
}

export function hiddenNavForTemplate(template: SetupTemplate, systems: NavSystem[]): string[] {
  const web = webSystem(systems);
  if (!web) return [];
  const keep = keepPathsForTemplate(template);
  const hidden: string[] = [];
  for (const section of web.nav) {
    for (const item of section.items) {
      if (!keep.has(item.path)) hidden.push(hiddenNavKey(web.id, item.path));
    }
  }
  return hidden;
}

export function navPreviewForTemplate(template: SetupTemplate, systems: NavSystem[]): SetupNavSection[] {
  const web = webSystem(systems);
  if (!web) return [];
  const keep = keepPathsForTemplate(template);
  return web.nav.map(section => ({
    title: section.title,
    items: section.items
      .filter(item => keep.has(item.path))
      .map(item => ({ label: item.label, path: item.path })),
  }));
}

export function seedWorkspace(input: {
  template: SetupTemplate;
  name: string;
  theme: ThemeChoice;
  current: WorkspaceDocState;
  systems: NavSystem[];
}): WorkspaceDocState {
  const name = input.name.trim() || DEFAULT_WORKSPACE_NAME;
  const theme = parseThemeChoice(input.theme);
  const otherHidden = (input.current.hiddenNav ?? []).filter(key => !key.startsWith("web:"));
  const hiddenNav = [...otherHidden, ...hiddenNavForTemplate(input.template, input.systems)];

  return {
    edits: {
      ...input.current.edits,
      [WORKSPACE_SETUP_COMPLETE_KEY]: "1",
      [WORKSPACE_NAME_KEY]: name,
      [WORKSPACE_THEME_KEY]: theme,
      [WORKSPACE_TEMPLATE_KEY]: input.template,
    },
    hiddenToc: [...(input.current.hiddenToc ?? [])],
    hiddenNav,
    addedNav: [],
    figmaBlocks: [...(input.current.figmaBlocks ?? [])],
    storybookBlocks: [...(input.current.storybookBlocks ?? [])],
  };
}

export function finishSetup(input: {
  form: SetupFormState;
  current: WorkspaceDocState;
  systems: NavSystem[];
}): SetupFinishResult | { error: string } {
  const nameError = validateWorkspaceName(input.form.name);
  if (nameError) return { error: nameError };
  return {
    state: seedWorkspace({
      template: input.form.template,
      name: input.form.name,
      theme: input.form.theme,
      current: input.current,
      systems: input.systems,
    }),
    theme: parseThemeChoice(input.form.theme),
    openFigmaImport: input.form.openFigmaImport === true,
    overviewPath: "/",
  };
}

export function isSetupPreviewRequest(search: string, hostname: string, isDev: boolean): boolean {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (params.get("setupWizard") !== "preview") return false;
  if (isDev) return true;
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export function previewStepFromSearch(search: string): SetupStep | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const raw = params.get("setupWizardStep");
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  if (raw === "1") return 1;
  return null;
}

export function readSessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeSessionFlag(key: string, on: boolean): void {
  try {
    if (on) sessionStorage.setItem(key, "1");
    else sessionStorage.removeItem(key);
  } catch {
    // Private mode can block sessionStorage. The in-memory UI still works.
  }
}
