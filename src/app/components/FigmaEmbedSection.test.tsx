/** @vitest-environment jsdom */
import { act, createElement, type ReactElement } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SiteSettingsContext } from "../contexts/SiteSettingsContext";
import type { FigmaBlock } from "../contexts/EditModeContext";
import { DEFAULT_AI_ASSIST_SETTINGS } from "../lib/aiAssist";

const api = vi.hoisted(() => ({
  figmaFetchNode: vi.fn(),
  figmaExportPreview: vi.fn(),
  loadStoredEmbedPreview: vi.fn(),
  aiGenerateDoc: vi.fn(),
}));

vi.mock("../lib/api", () => api);

import { FigmaEmbedSection } from "./FigmaEmbedSection";

const PAGE = "/components/button";
const URL = "https://www.figma.com/design/Abcdefghijklmnop123456/File?node-id=1-2";

const playgroundBlock: FigmaBlock = {
  id: "block-1",
  pageId: PAGE,
  url: URL,
  height: 560,
  fetchState: "done",
  nodeName: "Button",
  nodeType: "COMPONENT_SET",
  componentProps: [
    { name: "Size", type: "VARIANT", defaultValue: "Medium", options: ["Small", "Medium"] },
  ],
  variantSpecs: [
    { nodeId: "1:2", props: { Size: "Medium" } },
    { nodeId: "1:3", props: { Size: "Small" } },
  ],
};

function settingsValue() {
  return {
    storybookUrl: null,
    resolvedOrigin: "",
    loaded: true,
    saveStorybookUrl: async () => {},
    aiAssist: DEFAULT_AI_ASSIST_SETTINGS,
    aiAssistStatus: {
      enabled: false,
      provider: "anthropic" as const,
      model: "claude-sonnet-4-5",
      configured: false,
      ready: false,
    },
    saveAiAssist: async () => {},
    refreshAiAssistStatus: async () => {},
  };
}

function renderSection(options: {
  editing?: boolean;
  canEdit?: boolean;
  blocks?: FigmaBlock[];
  addedNavItems?: Array<{ id: string; sectionKey: string; path?: string; slug?: string; aliases?: string[] }>;
  pageId?: string;
}) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const editValue = {
    isEditing: options.editing ?? false,
    setIsEditing: () => {},
    getContent: (_id: string, fallback: string) => fallback,
    setContent: () => {},
    figmaBlocks: options.blocks ?? [playgroundBlock],
    addedNavItems: options.addedNavItems ?? [],
    addFigmaBlock: () => "block-1",
    removeFigmaBlock: () => {},
    updateFigmaBlock: () => {},
    updateFigmaBlockHeight: () => {},
  };
  const auth = {
    canEdit: options.canEdit ?? false,
    isAdmin: false,
  };
  const tree: ReactElement = createElement(
    MemoryRouter,
    null,
    createElement(
      AuthContext.Provider,
      { value: auth as never },
      createElement(
        SiteSettingsContext.Provider,
        { value: settingsValue() as never },
        createElement(
          EditModeContext.Provider,
          { value: editValue as never },
          createElement(FigmaEmbedSection, { pageId: options.pageId ?? PAGE }),
        ),
      ),
    ),
  );
  act(() => { root.render(tree); });
  return { host, root };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("FigmaEmbedSection previews", () => {
  let mounted: { host: HTMLDivElement; root: Root } | null = null;

  beforeEach(() => {
    api.figmaFetchNode.mockReset();
    api.figmaExportPreview.mockReset();
    api.loadStoredEmbedPreview.mockReset();
    api.aiGenerateDoc.mockReset();
    api.loadStoredEmbedPreview.mockResolvedValue(null);
    api.figmaExportPreview.mockResolvedValue({
      stored: [{ nodeId: "1:2", path: "embeds/Abcdefghijklmnop123456/1-2.png" }],
      missing: [],
      remainingNodeIds: [],
    });
  });

  afterEach(() => {
    if (!mounted) return;
    act(() => { mounted?.root.unmount(); });
    mounted.host.remove();
    mounted = null;
  });

  it("auto-exports and caches a preview when an editor opens an imported block", async () => {
    let exported = false;
    api.figmaExportPreview.mockImplementation(async () => {
      exported = true;
      return {
        stored: [{ nodeId: "1:2", path: "embeds/Abcdefghijklmnop123456/1-2.png" }],
        missing: [],
        remainingNodeIds: [],
      };
    });
    api.loadStoredEmbedPreview.mockImplementation(async () => (
      exported ? "https://cdn.example/preview.png" : null
    ));
    mounted = renderSection({ editing: true, canEdit: true });
    await flush();
    expect(api.figmaExportPreview).toHaveBeenCalled();
    expect(api.figmaExportPreview.mock.calls[0]?.[0]).toMatchObject({
      url: URL,
      nodeType: "COMPONENT_SET",
    });
    expect(mounted.host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/preview.png");
  });

  it("exports an uncached variant when an editor switches variants", async () => {
    api.loadStoredEmbedPreview.mockImplementation(async (_file: string, nodeId: string) => {
      if (nodeId === "1:2") return "https://cdn.example/medium.png";
      return null;
    });
    mounted = renderSection({ editing: true, canEdit: true });
    await flush();
    api.figmaExportPreview.mockClear();
    api.loadStoredEmbedPreview.mockImplementation(async (_file: string, nodeId: string) => (
      nodeId === "1:3" && api.figmaExportPreview.mock.calls.length > 0
        ? "https://cdn.example/small.png"
        : nodeId === "1:2"
          ? "https://cdn.example/medium.png"
          : null
    ));
    const small = [...mounted.host.querySelectorAll("button")].find(button => button.textContent === "Small");
    expect(small).toBeTruthy();
    await act(async () => { small?.click(); });
    await flush();
    expect(api.figmaExportPreview).toHaveBeenCalled();
    expect(api.figmaExportPreview.mock.calls[0]?.[0].nodeIds).toEqual(["1:3"]);
  });

  it("shows Refresh preview in Edit Mode and re-exports on click", async () => {
    api.loadStoredEmbedPreview.mockResolvedValue("https://cdn.example/preview.png");
    mounted = renderSection({ editing: true, canEdit: true });
    await flush();
    const refresh = [...mounted.host.querySelectorAll("button")].find(button => button.textContent === "Refresh preview");
    expect(refresh).toBeTruthy();
    api.figmaExportPreview.mockClear();
    api.loadStoredEmbedPreview.mockResolvedValue("https://cdn.example/refreshed.png");
    await act(async () => { refresh?.click(); });
    await flush();
    expect(api.figmaExportPreview).toHaveBeenCalled();
    expect(mounted.host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/refreshed.png");
  });

  it("shows the Figma error instead of a silent empty preview", async () => {
    api.figmaExportPreview.mockRejectedValue(new Error("Figma rate limit reached. Retry after 12."));
    mounted = renderSection({ editing: true, canEdit: true });
    await flush();
    expect(mounted.host.textContent).toContain("Figma rate limit reached. Retry after 12.");
    expect(mounted.host.textContent).not.toContain("No stored preview");
  });

  it("never calls Figma or figma-proxy for a public visitor", async () => {
    api.loadStoredEmbedPreview.mockResolvedValue("https://cdn.example/public.png");
    mounted = renderSection({ editing: false, canEdit: false });
    await flush();
    expect(api.figmaFetchNode).not.toHaveBeenCalled();
    expect(api.figmaExportPreview).not.toHaveBeenCalled();
    expect(api.loadStoredEmbedPreview).toHaveBeenCalled();
    expect(mounted.host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/public.png");
    expect(mounted.host.textContent).not.toContain("Refresh preview");
  });

  it("shows No stored preview to a visitor when nothing is cached", async () => {
    mounted = renderSection({ editing: false, canEdit: false });
    await flush();
    expect(api.figmaExportPreview).not.toHaveBeenCalled();
    expect(api.figmaFetchNode).not.toHaveBeenCalled();
    expect(mounted.host.textContent).toContain("No stored preview");
  });

  it("shows a block saved under the legacy draft path on the title slug page", async () => {
    api.loadStoredEmbedPreview.mockResolvedValue("https://cdn.example/premier.png");
    mounted = renderSection({
      editing: false,
      canEdit: false,
      pageId: "/components/premier-card",
      addedNavItems: [{
        id: "added-1798558872781",
        sectionKey: "web:Components",
        slug: "premier-card",
        path: "/components/premier-card",
        aliases: ["/drafts/added-1798558872781"],
      }],
      blocks: [{
        ...playgroundBlock,
        id: "figma-1798558886833",
        pageId: "/drafts/added-1798558872781",
        nodeName: "Premier Card",
      }],
    });
    await flush();
    expect(mounted.host.textContent).toContain("Premier Card");
    expect(mounted.host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/premier.png");
  });

  it("does not show a block whose added page was deleted", async () => {
    mounted = renderSection({
      editing: false,
      canEdit: false,
      pageId: "/components/premier-card",
      addedNavItems: [{
        id: "added-1798558872781",
        sectionKey: "web:Components",
        slug: "premier-card",
        path: "/components/premier-card",
      }],
      blocks: [{
        ...playgroundBlock,
        id: "figma-1798558747971",
        pageId: "/drafts/added-1798558651100",
        nodeName: "Orphan Card",
      }],
    });
    await flush();
    expect(mounted.host.textContent).not.toContain("Orphan Card");
  });
});
