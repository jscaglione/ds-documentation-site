import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SiteSettingsContext } from "../contexts/SiteSettingsContext";
import { AiAssistProvider } from "../contexts/AiAssistContext";
import { AiAssistDialog, AiAssistLauncher, shouldShowAiAssistButton } from "./AiAssistPanel";
import { AiAssistAdminSection } from "./AiAssistAdminSection";
import { DEFAULT_AI_ASSIST_SETTINGS } from "../lib/aiAssist";

function renderAssist(
  node: ReactElement,
  options: {
    editing?: boolean;
    canEdit?: boolean;
    ready?: boolean;
    enabled?: boolean;
    configured?: boolean;
    provider?: "openai" | "anthropic";
  } = {},
) {
  const ready = options.ready ?? false;
  const editValue = {
    isEditing: options.editing ?? false,
    setIsEditing: () => {},
    getContent: (_id: string, fallback: string) => fallback,
    setContent: () => {},
    figmaBlocks: [],
  };
  const settings = {
    storybookUrl: null,
    resolvedOrigin: "",
    loaded: true,
    saveStorybookUrl: async () => {},
    aiAssist: {
      ...DEFAULT_AI_ASSIST_SETTINGS,
      enabled: options.enabled ?? ready,
      primaryProvider: options.provider ?? "anthropic",
    },
    aiAssistStatus: {
      enabled: options.enabled ?? ready,
      provider: options.provider ?? "anthropic",
      model: options.provider === "openai" ? "gpt-4.1-mini" : "claude-sonnet-4-5",
      configured: options.configured ?? ready,
      ready,
    },
    saveAiAssist: async () => {},
    refreshAiAssistStatus: async () => {},
  };
  const auth = {
    canEdit: options.canEdit ?? true,
    isAdmin: true,
  };
  return renderToStaticMarkup(
    createElement(AuthContext.Provider, { value: auth as never },
      createElement(SiteSettingsContext.Provider, { value: settings as never },
        createElement(EditModeContext.Provider, { value: editValue as never },
          createElement(AiAssistProvider, null, node),
        ),
      ),
    ),
  );
}

describe("AI Assist edit-mode visibility", () => {
  it("stays dormant unless edit mode is on and assist is ready", () => {
    expect(shouldShowAiAssistButton({ isEditing: false, canEdit: true, ready: true })).toBe(false);
    expect(shouldShowAiAssistButton({ isEditing: true, canEdit: true, ready: false })).toBe(false);
    expect(shouldShowAiAssistButton({ isEditing: true, canEdit: false, ready: true })).toBe(false);
    expect(shouldShowAiAssistButton({ isEditing: true, canEdit: true, ready: true })).toBe(true);
  });

  it("hides the generate button when assist is off or unconfigured", () => {
    expect(renderAssist(createElement(AiAssistLauncher), { editing: true, ready: false })).toBe("");
    expect(renderAssist(createElement(AiAssistLauncher), { editing: false, ready: true })).toBe("");
  });

  it("shows Generate with AI when edit mode is on and assist is ready", () => {
    const html = renderAssist(createElement(AiAssistLauncher), { editing: true, ready: true, provider: "openai" });
    expect(html).toContain("Generate with AI");
  });
});

describe("AI Assist dialog", () => {
  it("renders nothing while closed", () => {
    expect(renderAssist(createElement(AiAssistDialog, { open: false, onClose: () => {} }))).toBe("");
  });

  it("shows the active provider, model, section choices, and preview gate", () => {
    const html = renderAssist(
      createElement(AiAssistDialog, { open: true, onClose: () => {} }),
      { ready: true, provider: "openai" },
    );
    expect(html).toContain("Generate with AI");
    expect(html).toContain("Using OpenAI");
    expect(html).toContain("gpt-4.1-mini");
    expect(html).toContain("Overview");
    expect(html).toContain("Usage guidelines");
    expect(html).toContain("Accessibility notes");
    expect(html).toContain("Generate preview");
    expect(html).not.toContain("Applied");
  });
});

describe("AI Assist admin section", () => {
  it("shows configured status without rendering a raw key", () => {
    const html = renderAssist(
      createElement(AiAssistAdminSection, {
        anthropic: {
          service: "anthropic",
          last4: "wxyz",
          configured: true,
          updated_at: "2026-12-19T12:00:00Z",
          secret: "sk-ant-should-not-appear",
        },
        openai: {
          service: "openai",
          last4: "",
          configured: false,
          updated_at: "",
        },
      }),
      { enabled: true, configured: true, ready: true },
    );
    expect(html).toContain("AI Assist");
    expect(html).toContain("Enable AI assist");
    expect(html).toContain("Primary provider");
    expect(html).toContain("Claude key: Configured");
    expect(html).toContain("OpenAI key: Not configured");
    expect(html).not.toContain("sk-ant-should-not-appear");
    expect(html).not.toContain("secret");
  });
});
