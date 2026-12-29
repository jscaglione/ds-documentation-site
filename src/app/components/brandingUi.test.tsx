import { createElement, createRef, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import "../../design-systems";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SiteSettingsContext } from "../contexts/SiteSettingsContext";
import { DEFAULT_BRANDING } from "../lib/branding";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";
import { SegmentProvider } from "../contexts/SegmentContext";
import { BrandingSettingsCard } from "./BrandingSettingsCard";
import { SetupWizardDialog } from "./SetupWizardDialog";
import { roleGateDecision } from "../lib/accountApproval";

function installStorage() {
  const store = new Map<string, string>();
  const memory = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() { return store.size; },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: memory });
}

beforeAll(installStorage);

const editValue = {
  isEditing: false,
  setIsEditing: () => {},
  getContent: (_id: string, fallback: string) => fallback,
  setContent: () => {},
  hiddenNavItems: new Set<string>(),
  addedNavItems: [],
  storybookBlocks: [],
  loading: false,
};

function authValue(overrides: Record<string, unknown> = {}) {
  return {
    session: null,
    profile: null,
    role: null,
    loading: false,
    canEdit: false,
    isAdmin: false,
    isApproved: false,
    approvalStatus: null,
    passwordRecovery: false,
    clearPasswordRecovery: () => {},
    signIn: async () => {},
    signUp: async () => ({ needsConfirmation: false }),
    signOut: async () => {},
    ...overrides,
  };
}

function settingsValue(overrides: Record<string, unknown> = {}) {
  return {
    storybookUrl: null,
    resolvedOrigin: "",
    loaded: true,
    saveStorybookUrl: async () => {},
    aiAssist: { enabled: false, primaryProvider: "anthropic", anthropicModel: "", openaiModel: "" },
    aiAssistStatus: { enabled: false, provider: "anthropic", model: "", configured: false, ready: false },
    saveAiAssist: async () => {},
    refreshAiAssistStatus: async () => {},
    branding: DEFAULT_BRANDING,
    brandingLoaded: true,
    saveBranding: async () => {},
    ...overrides,
  };
}

function render(node: ReactElement, options: {
  auth?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  path?: string;
} = {}) {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      { value: authValue(options.auth) as never },
      createElement(
        SiteSettingsContext.Provider,
        { value: settingsValue(options.settings) as never },
        createElement(
          EditModeContext.Provider,
          { value: editValue as never },
          createElement(MemoryRouter, { initialEntries: [options.path ?? "/"] }, node),
        ),
      ),
    ),
  );
}

describe("header branding", () => {
  it("renders the default name and icon in the header brand link", () => {
    const html = render(createElement(TopBar, { onMobileMenuToggle: () => {}, isMobileMenuOpen: false }));
    expect(html).toContain("DS Docs");
    expect(html).toContain('data-brand-icon="default"');
    expect(html).toContain("data-brand-name");
    expect(html).not.toContain("github.com");
    expect(html).not.toContain("GitHub");
    expect(html).not.toContain("data-ds-version");
  });

  it("renders a saved name, icon, and design system version", () => {
    const html = render(
      createElement(TopBar, { onMobileMenuToggle: () => {}, isMobileMenuOpen: false }),
      { settings: { branding: { name: "Sallie DS", icon: "Gem", version: "1.0" } } },
    );
    expect(html).toContain("Sallie DS");
    expect(html).toContain('data-brand-icon="Gem"');
    expect(html).toContain("data-ds-version");
    expect(html).toContain("v1.0");
    expect(html).not.toContain(">DS Docs<");
  });

  it("does not render a GitHub link in the mobile docs drawer", () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthContext.Provider,
        { value: authValue() as never },
        createElement(
          SiteSettingsContext.Provider,
          { value: settingsValue() as never },
          createElement(
            EditModeContext.Provider,
            { value: editValue as never },
            createElement(
              MemoryRouter,
              { initialEntries: ["/"] },
              createElement(
                SegmentProvider,
                null,
                createElement(Sidebar, {
                  layout: "drawer",
                  isOpen: true,
                  expandSection: null,
                  onClose: () => {},
                  onOpen: () => {},
                  returnFocusRef: createRef<HTMLElement>(),
                  menuButtonRef: createRef<HTMLButtonElement>(),
                }),
              ),
            ),
          ),
        ),
      ),
    );
    expect(html).toContain("Sign in");
    expect(html).toContain("DS Docs");
    expect(html).toContain("v2.22.0");
    expect(html).toContain("Beta");
    expect(html).not.toContain("github.com");
    expect(html).not.toContain("GitHub");
  });
});

describe("admin branding settings", () => {
  it("hides the settings card unless the caller is an admin", () => {
    const hidden = render(createElement(BrandingSettingsCard), { auth: { isAdmin: false } });
    expect(hidden).toBe("");
    const shown = render(createElement(BrandingSettingsCard), {
      auth: { isAdmin: true, isApproved: true, role: "admin" },
      settings: { branding: { name: "Sallie DS", icon: "Gem", version: "1.0" } },
    });
    expect(shown).toContain("Design system branding");
    expect(shown).toContain("Sallie DS");
    expect(shown).toContain("Design system version");
    expect(shown).toContain("Save branding");
    expect(shown).toContain('data-branding-settings');
  });

  it("keeps Settings limited to admins", () => {
    expect(roleGateDecision({
      configured: true,
      loading: false,
      signedIn: true,
      isApproved: true,
      approvalStatus: "approved",
      role: "editor",
      allow: ["admin"],
    })).toBe("forbidden");
    expect(roleGateDecision({
      configured: true,
      loading: false,
      signedIn: true,
      isApproved: true,
      approvalStatus: "approved",
      role: "viewer",
      allow: ["admin"],
    })).toBe("forbidden");
    expect(roleGateDecision({
      configured: true,
      loading: false,
      signedIn: true,
      isApproved: true,
      approvalStatus: "approved",
      role: "admin",
      allow: ["admin"],
    })).toBe("ok");
  });
});

describe("setup wizard branding", () => {
  it("lets the wizard pick a name and icon on the details step", () => {
    const html = renderToStaticMarkup(createElement(SetupWizardDialog, {
      open: true,
      systems: DESIGN_SYSTEMS,
      initialForm: { step: 2, name: "Acme UI", icon: "Layers" },
      onClose: () => {},
      onFinish: () => {},
    }));
    expect(html).toContain("Design system name");
    expect(html).toContain("Acme UI");
    expect(html).toContain("Design system icon");
    expect(html).toContain('aria-label="Layers"');
    expect(html).toContain('data-brand-icon="Layers"');
  });
});
