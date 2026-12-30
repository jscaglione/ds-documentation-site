import { describe, expect, it } from "vitest";
import "../../design-systems";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { EMPTY_DOC_STATE } from "./api";
import {
  WORKSPACE_NAME_KEY,
  WORKSPACE_SETUP_COMPLETE_KEY,
  WORKSPACE_COMPONENT_SCAFFOLD_KEY,
  WORKSPACE_TEMPLATE_KEY,
  WORKSPACE_THEME_KEY,
  STARTER_COMPONENT_LABELS,
  STARTER_COMPONENT_PATHS,
  defaultSetupForm,
  finishSetup,
  hiddenNavForTemplate,
  isSetupPreviewRequest,
  isWorkspaceInitialized,
  navPreviewForTemplate,
  seedWorkspace,
  shouldAutoTriggerSetup,
  validateWorkspaceName,
  wizardBack,
  wizardNext,
  type WorkspaceDocState,
} from "./workspaceSetup";

function emptyState(overrides: Partial<WorkspaceDocState> = {}): WorkspaceDocState {
  return {
    ...EMPTY_DOC_STATE,
    edits: {},
    hiddenToc: [],
    hiddenNav: [],
    addedNav: [],
    figmaBlocks: [],
    storybookBlocks: [],
    ...overrides,
  };
}

describe("setup trigger safety", () => {
  it("treats a fresh empty workspace as uninitialized", () => {
    expect(isWorkspaceInitialized(emptyState())).toBe(false);
  });

  it("auto-triggers for an admin on a fresh empty workspace", () => {
    expect(shouldAutoTriggerSetup({
      isAdmin: true,
      authLoading: false,
      docLoading: false,
      initialized: false,
      dismissedThisSession: false,
    })).toBe(true);
  });

  it("does not auto-trigger when the workspace already has edits", () => {
    const state = emptyState({ edits: { "page-home-title": "Acme" } });
    expect(isWorkspaceInitialized(state)).toBe(true);
    expect(shouldAutoTriggerSetup({
      isAdmin: true,
      authLoading: false,
      docLoading: false,
      initialized: true,
      dismissedThisSession: false,
    })).toBe(false);
  });

  it("does not auto-trigger when pages were added or hidden", () => {
    expect(isWorkspaceInitialized(emptyState({
      addedNav: [{ id: "added-1", sectionKey: "web:Components" }],
    }))).toBe(true);
    expect(isWorkspaceInitialized(emptyState({
      hiddenNav: ["web:/components/button"],
    }))).toBe(true);
  });

  it("does not auto-trigger after setup is already complete", () => {
    const state = emptyState({ edits: { [WORKSPACE_SETUP_COMPLETE_KEY]: "1" } });
    expect(isWorkspaceInitialized(state)).toBe(true);
    expect(shouldAutoTriggerSetup({
      isAdmin: true,
      authLoading: false,
      docLoading: false,
      initialized: isWorkspaceInitialized(state),
      dismissedThisSession: false,
    })).toBe(false);
  });

  it("does not auto-trigger for editors, viewers, or signed-out visitors", () => {
    for (const isAdmin of [false]) {
      expect(shouldAutoTriggerSetup({
        isAdmin,
        authLoading: false,
        docLoading: false,
        initialized: false,
        dismissedThisSession: false,
      })).toBe(false);
    }
  });

  it("does not auto-trigger while auth or docs are still loading", () => {
    expect(shouldAutoTriggerSetup({
      isAdmin: true,
      authLoading: true,
      docLoading: false,
      initialized: false,
      dismissedThisSession: false,
    })).toBe(false);
    expect(shouldAutoTriggerSetup({
      isAdmin: true,
      authLoading: false,
      docLoading: true,
      initialized: false,
      dismissedThisSession: false,
    })).toBe(false);
  });

  it("treats imported components as an initialized workspace", () => {
    expect(isWorkspaceInitialized(emptyState(), 2)).toBe(true);
  });
});

describe("workspace seeding", () => {
  it("seeds a blank slate with Overview only and the setup flag", () => {
    const next = seedWorkspace({
      template: "blank",
      name: "Acme UI",
      theme: "dark",
      current: emptyState(),
      systems: DESIGN_SYSTEMS,
    });

    expect(next.edits[WORKSPACE_SETUP_COMPLETE_KEY]).toBe("1");
    expect(next.edits[WORKSPACE_NAME_KEY]).toBe("Acme UI");
    expect(next.edits[WORKSPACE_THEME_KEY]).toBe("dark");
    expect(next.edits[WORKSPACE_TEMPLATE_KEY]).toBe("blank");
    expect(next.addedNav).toEqual([]);
    expect(next.hiddenNav).toEqual(hiddenNavForTemplate("blank", DESIGN_SYSTEMS));
    expect(next.hiddenNav).toContain("web:/components/button");
    expect(next.hiddenNav).toContain("web:/foundations/colors");
    expect(next.hiddenNav).not.toContain("web:/");

    const preview = navPreviewForTemplate("blank", DESIGN_SYSTEMS);
    const visible = preview.flatMap(section => section.items.map(item => item.path));
    expect(visible).toEqual(["/"]);
  });

  it("seeds a starter scaffold with foundations and an empty Components section", () => {
    const next = seedWorkspace({
      template: "starter",
      name: "Northstar",
      theme: "system",
      current: emptyState({ edits: { "page-home-title": "Keep me" } }),
      systems: DESIGN_SYSTEMS,
    });

    expect(next.edits["page-home-title"]).toBe("Keep me");
    expect(next.edits[WORKSPACE_SETUP_COMPLETE_KEY]).toBe("1");
    expect(next.edits[WORKSPACE_NAME_KEY]).toBe("Northstar");
    expect(next.edits[WORKSPACE_THEME_KEY]).toBe("system");
    expect(next.edits[WORKSPACE_TEMPLATE_KEY]).toBe("starter");
    expect(next.hiddenNav).toContain("web:/components/button");
    expect(next.hiddenNav).toContain("web:/foundations/icons");
    expect(next.hiddenNav).not.toContain("web:/");
    expect(next.hiddenNav).not.toContain("web:/getting-started/installation");
    expect(next.hiddenNav).not.toContain("web:/foundations/colors");
    expect(next.hiddenNav).not.toContain("web:/foundations/typography");
    expect(next.hiddenNav).not.toContain("web:/foundations/spacing");

    const preview = navPreviewForTemplate("starter", DESIGN_SYSTEMS);
    expect(preview.find(section => section.title === "Getting Started")?.items.map(item => item.label)).toEqual([
      "Overview",
      "Installation",
      "Theming",
    ]);
    expect(preview.find(section => section.title === "Foundations")?.items.map(item => item.label)).toEqual([
      "Colors",
      "Typography",
      "Spacing",
    ]);
    expect(preview.find(section => section.title === "Components")?.items).toEqual([]);
    expect(next.edits[WORKSPACE_COMPONENT_SCAFFOLD_KEY]).toBe("0");
  });

  it("keeps the common component scaffold off unless starter opts in", () => {
    const off = seedWorkspace({
      template: "starter",
      name: "Northstar",
      theme: "system",
      includeComponentScaffold: false,
      current: emptyState(),
      systems: DESIGN_SYSTEMS,
    });
    expect(off.edits[WORKSPACE_COMPONENT_SCAFFOLD_KEY]).toBe("0");
    for (const path of STARTER_COMPONENT_PATHS) {
      expect(off.hiddenNav).toContain(`web:${path}`);
    }
    expect(off.hiddenNav).toContain("web:/components/avatar");
    expect(navPreviewForTemplate("starter", DESIGN_SYSTEMS, false)
      .find(section => section.title === "Components")?.items).toEqual([]);

    const on = seedWorkspace({
      template: "starter",
      name: "Northstar",
      theme: "system",
      includeComponentScaffold: true,
      current: emptyState(),
      systems: DESIGN_SYSTEMS,
    });
    expect(on.edits[WORKSPACE_COMPONENT_SCAFFOLD_KEY]).toBe("1");
    for (const path of STARTER_COMPONENT_PATHS) {
      expect(on.hiddenNav).not.toContain(`web:${path}`);
    }
    expect(on.hiddenNav).toContain("web:/components/avatar");
    expect(on.hiddenNav).toContain("web:/components/dropdown");
    expect(on.hiddenNav).toContain("web:/foundations/icons");
    expect(navPreviewForTemplate("starter", DESIGN_SYSTEMS, true)
      .find(section => section.title === "Components")?.items.map(item => item.label)).toEqual([
      ...STARTER_COMPONENT_LABELS,
    ]);
  });

  it("never enables component pages for blank slate", () => {
    const next = seedWorkspace({
      template: "blank",
      name: "Acme UI",
      theme: "light",
      includeComponentScaffold: true,
      current: emptyState(),
      systems: DESIGN_SYSTEMS,
    });
    expect(next.edits[WORKSPACE_COMPONENT_SCAFFOLD_KEY]).toBe("0");
    expect(next.hiddenNav).toContain("web:/components/button");
    expect(navPreviewForTemplate("blank", DESIGN_SYSTEMS, true)
      .flatMap(section => section.items.map(item => item.path))).toEqual(["/"]);
  });
});

describe("wizard flow", () => {
  it("moves forward and back while keeping form choices", () => {
    let form = defaultSetupForm();
    form = { ...form, template: "blank" };
    form = wizardNext(form);
    expect(form.step).toBe(2);
    expect(form.template).toBe("blank");

    form = { ...form, name: "Acme UI", theme: "light", openFigmaImport: true, includeComponentScaffold: true };
    form = wizardNext(form);
    expect(form.step).toBe(3);
    expect(form.name).toBe("Acme UI");
    expect(form.theme).toBe("light");
    expect(form.openFigmaImport).toBe(true);
    expect(form.includeComponentScaffold).toBe(true);

    form = wizardBack(form);
    expect(form.step).toBe(2);
    expect(form.template).toBe("blank");
    expect(form.name).toBe("Acme UI");
    expect(form.openFigmaImport).toBe(true);
    expect(form.includeComponentScaffold).toBe(true);

    form = wizardBack(form);
    expect(form.step).toBe(1);
    expect(form.template).toBe("blank");
  });

  it("blocks Next on step 2 when the name is empty", () => {
    const form = wizardNext({ ...defaultSetupForm(), step: 2, name: "   " });
    expect(form.step).toBe(2);
    expect(form.nameError).toBe("Enter a design system name.");
    expect(validateWorkspaceName("A")).toBe("Use at least 2 characters.");
  });

  it("finishes with the seeded state and optional Figma Import handoff", () => {
    const result = finishSetup({
      form: {
        ...defaultSetupForm(),
        step: 3,
        template: "starter",
        name: "Acme UI",
        theme: "dark",
        openFigmaImport: true,
      },
      current: emptyState(),
      systems: DESIGN_SYSTEMS,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.overviewPath).toBe("/");
    expect(result.openFigmaImport).toBe(true);
    expect(result.theme).toBe("dark");
    expect(result.state.edits[WORKSPACE_SETUP_COMPLETE_KEY]).toBe("1");
    expect(result.state.edits[WORKSPACE_TEMPLATE_KEY]).toBe("starter");
    expect(result.branding).toEqual({ name: "Acme UI", icon: { type: "preset", name: "default" }, version: "" });
  });

  it("allows the localhost preview hook and ignores it on a public host", () => {
    expect(isSetupPreviewRequest("?setupWizard=preview", "localhost", false)).toBe(true);
    expect(isSetupPreviewRequest("?setupWizard=preview", "jamesscaglione.com", false)).toBe(false);
    expect(isSetupPreviewRequest("?setupWizard=preview", "jamesscaglione.com", true)).toBe(true);
    expect(isSetupPreviewRequest("", "localhost", true)).toBe(false);
  });
});
