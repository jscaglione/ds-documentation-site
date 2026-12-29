import { createElement, createRef, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import "../../design-systems";
import { WEB_CHANGELOG } from "../../design-systems/web/changelog";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SegmentProvider } from "../contexts/SegmentContext";
import { TopBar } from "../components/TopBar";
import { Sidebar } from "../components/Sidebar";
import { OverviewPage } from "../pages/OverviewPage";
import { ChangelogPage } from "../pages/ChangelogPage";
import {
  countBuiltInDesignTokens,
  countDocumentedColorSwatches,
  countDocumentedComponents,
  countDocumentedPages,
  countStorybookStories,
  overviewStats,
} from "./overviewStats";
import {
  latestWebRelease,
  latestWebReleaseDate,
  latestWebVersion,
  overviewVersionText,
  sidebarUpdatedText,
  sidebarVersionText,
  versionBadgeText,
} from "./release";
import { PALETTE_STEPS } from "../pages/ColorsPage";
import { TYPE_SCALE } from "../pages/TypographyPage";
import { SPACING_SCALE } from "../pages/SpacingPage";
import { web } from "../../design-systems/web";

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

const authValue = {
  session: null,
  profile: null,
  role: null,
  loading: false,
  canEdit: false,
  isAdmin: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  signIn: async () => {},
  signUp: async () => ({ needsConfirmation: false }),
  signOut: async () => {},
};

function renderApp(node: ReactElement, path = "/") {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      { value: authValue as never },
      createElement(
        EditModeContext.Provider,
        { value: editValue as never },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(SegmentProvider, null, node)),
      ),
    ),
  );
}

describe("release metadata", () => {
  it("reads the current version and date from WEB_CHANGELOG[0]", () => {
    const latest = WEB_CHANGELOG[0];
    expect(latest.version).toBe(WEB_CHANGELOG[0].version);
    expect(latest.version).toBe("2.22.0");
    expect(latestWebRelease()).toBe(latest);
    expect(latestWebVersion()).toBe(latest.version);
    expect(latestWebReleaseDate()).toBe(latest.date);
    expect(versionBadgeText()).toBe(`v${latest.version}`);
    expect(overviewVersionText()).toBe(`Version ${latest.version}`);
    expect(sidebarVersionText()).toBe(`DS Docs v${latest.version}`);
    expect(sidebarUpdatedText()).toBe(`Last updated ${latest.date}`);
    expect(versionBadgeText()).not.toContain("2.6.0");
  });
});

describe("overview stats", () => {
  it("counts documented Web components from the design-system nav", () => {
    const expected = web.components.length;
    expect(countDocumentedComponents()).toBe(expected);
    expect(expected).toBeGreaterThan(0);
    expect(String(expected)).not.toBe("48");
  });

  it("drops hidden component pages and includes added Components drafts", () => {
    const hiddenPath = web.components[0]?.slug
      ? `/components/${web.components[0].slug}`
      : "/components/button";
    expect(
      countDocumentedComponents({
        hiddenNavItems: [`web:${hiddenPath}`],
      }),
    ).toBe(web.components.length - 1);
    expect(
      countDocumentedComponents({
        addedNavItems: [{ id: "draft-1", sectionKey: "web:Components" }],
      }),
    ).toBe(web.components.length + 1);
  });

  it("counts built-in design tokens from documented foundation definitions", () => {
    const tokens = countBuiltInDesignTokens();
    expect(countDocumentedColorSwatches()).toBeGreaterThan(0);
    expect(tokens).toBe(
      countDocumentedColorSwatches() + PALETTE_STEPS.length + TYPE_SCALE.length + SPACING_SCALE.length,
    );
    expect(String(tokens)).not.toBe("210+");
  });

  it("counts Storybook stories from story modules, not a fabricated frame total", () => {
    const stories = countStorybookStories();
    expect(stories).toBeGreaterThan(0);
    expect(
      countStorybookStories({
        "Button.stories.tsx": {
          default: {},
          Primary: {},
          Secondary: {},
        },
      }),
    ).toBe(2);
    expect(String(stories)).not.toBe("320+");
    expect(countDocumentedPages()).toBeGreaterThan(web.components.length);
  });

  it("labels accessibility as a WCAG AA target", () => {
    const stats = overviewStats();
    expect(stats.map(stat => stat.value)).toEqual([
      String(countDocumentedComponents()),
      String(countBuiltInDesignTokens()),
      String(countStorybookStories()),
      "WCAG AA",
    ]);
    expect(stats.find(stat => stat.id === "accessibility-target")?.label).toBe("Accessibility target");
    expect(stats.some(stat => stat.value === "48" || stat.value === "210+" || stat.value === "320+" || stat.value === "AA")).toBe(false);
  });
});

describe("version badges and beta framing", () => {
  it("renders the overview badge and stats from live data", () => {
    const html = renderApp(createElement(OverviewPage));
    expect(html).toContain(overviewVersionText());
    expect(html).toContain(`Version ${WEB_CHANGELOG[0].version}`);
    expect(html).toContain("Beta");
    expect(html).toContain(String(countDocumentedComponents()));
    expect(html).toContain(String(countBuiltInDesignTokens()));
    expect(html).toContain(String(countStorybookStories()));
    expect(html).toContain("WCAG AA");
    expect(html).not.toContain("Version 2.6.0");
    expect(html).not.toContain("210+");
    expect(html).not.toContain("320+");
    expect(html).not.toContain(">48<");
  });

  it("hides the header version badge when no design system version is set", () => {
    const html = renderApp(createElement(TopBar, { onMobileMenuToggle: () => {}, isMobileMenuOpen: false }));
    expect(html).not.toContain("data-ds-version");
    expect(html).not.toContain(versionBadgeText());
    expect(html).not.toContain("Beta");
  });

  it("renders the sidebar footer from WEB_CHANGELOG[0] with a Beta pill", () => {
    const html = renderApp(
      createElement(Sidebar, {
        layout: "full",
        isOpen: true,
        expandSection: null,
        onClose: () => {},
        onOpen: () => {},
        returnFocusRef: createRef<HTMLElement>(),
        menuButtonRef: createRef<HTMLButtonElement>(),
      }),
    );
    expect(html).toContain(sidebarVersionText());
    expect(html).toContain(sidebarUpdatedText());
    expect(html).toContain("Beta");
    expect(html).toContain("DS Docs");
    expect(html).not.toContain("Design System v2.6.0");
    expect(html).not.toContain("Design System v");
    expect(html).not.toContain("Last updated December 2026");
  });

  it("frames the changelog as pre-release beta builds", () => {
    const html = renderApp(
      createElement(ChangelogPage, {
        pageId: "changelog-web",
        entries: WEB_CHANGELOG,
        systemLabel: "Web",
      }),
      "/changelog",
    );
    expect(html).toContain("Beta");
    expect(html).toContain("pre-release");
    expect(html).toContain("primary build phase");
    expect(html).toContain(`v${WEB_CHANGELOG[0].version}`);
  });
});
