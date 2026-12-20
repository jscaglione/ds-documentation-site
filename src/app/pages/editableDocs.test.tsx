import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import type { ReactElement } from "react";
import "../../design-systems";
import { EditModeContext } from "../contexts/EditModeContext";
import { SegmentProvider } from "../contexts/SegmentContext";
import { PlaceholderPage } from "./PlaceholderPage";
import { DraftPage } from "./DraftPage";
import { ButtonPage } from "./ButtonPage";
import { InstallationPage } from "./InstallationPage";
import { ThemingPage } from "./ThemingPage";
import { ColorsPage } from "./ColorsPage";
import { TypographyPage } from "./TypographyPage";
import { SpacingPage } from "./SpacingPage";
import { IconsPage } from "./IconsPage";
import { OverviewPage } from "./OverviewPage";
import { SegmentLandingPage } from "./SegmentLandingPage";
import { ChangelogPage } from "./ChangelogPage";
import { WEB_CHANGELOG } from "../../design-systems/web/changelog";
import {
  PLACEHOLDER_BODY_FALLBACK,
  placeholderEditKeys,
} from "../lib/docEdits";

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

function renderDoc(
  node: ReactElement,
  options: {
    path?: string;
    editing?: boolean;
    edits?: Record<string, string>;
    segment?: boolean;
    addedNavItems?: { id: string; sectionKey: string }[];
    loading?: boolean;
  } = {},
) {
  const edits = options.edits ?? {};
  const path = options.path ?? "/";
  const draftId = path.startsWith("/drafts/") ? path.slice("/drafts/".length).replace(/\/+$/, "") : "";
  const value = {
    isEditing: options.editing ?? false,
    setIsEditing: () => {},
    getContent: (id: string, fallback: string) => (Object.prototype.hasOwnProperty.call(edits, id) ? edits[id] : fallback),
    setContent: () => {},
    storybookBlocks: [],
    loading: options.loading ?? false,
    addedNavItems: options.addedNavItems ?? (draftId ? [{ id: draftId, sectionKey: "web:Components" }] : []),
  };
  const page = options.segment ? <SegmentProvider>{node}</SegmentProvider> : node;
  const routed = (options.path ?? "/").startsWith("/drafts/")
    ? <Routes><Route path="/drafts/:id" element={page} /></Routes>
    : page;
  return renderToStaticMarkup(
    <EditModeContext.Provider value={value as never}>
      <MemoryRouter initialEntries={[options.path ?? "/"]}>{routed}</MemoryRouter>
    </EditModeContext.Provider>,
  );
}

function expectEdit(html: string, id: string) {
  expect(html).toContain(`data-edit-id="${id}"`);
}

describe("PlaceholderPage", () => {
  it("renders the coming-soon fallback and page-scoped keys", () => {
    const html = renderDoc(
      <PlaceholderPage title="Avatar" description="Visual representation of users via image or generated initials." />,
      { path: "/components/avatar" },
    );
    const keys = placeholderEditKeys("/components/avatar");
    expect(html).toContain("Coming soon");
    expect(html).toContain("This page is in progress");
    expect(html).toContain("Avatar");
    expectEdit(html, keys.title);
    expectEdit(html, keys.description);
    expect(html).not.toContain(`data-edit-id="${keys.body}"`);
    expect(html).not.toContain("contenteditable");
  });

  it("uses a different key on another design system", () => {
    const html = renderDoc(
      <PlaceholderPage title="Button" description="Pressable action control for React Native." />,
      { path: "/mobile/components/button" },
    );
    expectEdit(html, "page-mobile-components-button-title");
    expect(html).not.toContain("page-components-button-title");
    expect(html).toContain("Coming soon");
  });

  it("hides the stub once the body is written and shows that copy in preview", () => {
    const keys = placeholderEditKeys("/components/avatar");
    const html = renderDoc(
      <PlaceholderPage title="Avatar" description="Visual representation of users via image or generated initials." />,
      { path: "/components/avatar", edits: { [keys.body]: "Avatars show a photo or initials." } },
    );
    expect(html).not.toContain("Coming soon");
    expect(html).not.toContain("This page is in progress");
    expect(html).toContain("Avatars show a photo or initials.");
    expectEdit(html, keys.body);
    expectEdit(html, keys.bodyTitle);
  });

  it("hides the stub when only the description changes, without inventing a body", () => {
    const keys = placeholderEditKeys("/components/card");
    const html = renderDoc(
      <PlaceholderPage title="Card" description="Flexible container surfaces." />,
      { path: "/components/card", edits: { [keys.description]: "A surface for grouping related content." } },
    );
    expect(html).not.toContain("Coming soon");
    expect(html).not.toContain("This page is in progress");
    expect(html).toContain("A surface for grouping related content.");
    expect(html).not.toContain(PLACEHOLDER_BODY_FALLBACK);
  });

  it("shows editable fields in edit mode and still marks an untouched page as coming soon", () => {
    const html = renderDoc(
      <PlaceholderPage title="Avatar" description="Visual representation of users via image or generated initials." />,
      { path: "/components/avatar", editing: true },
    );
    expect(html).toContain("Coming soon");
    expect(html).not.toContain("This page is in progress");
    expect(html).toContain('data-edit-id="page-components-avatar-body"');
    expect(html).toContain("contenteditable");
    expect(html).toContain("user-select:text");
  });
});

describe("DraftPage", () => {
  it("keeps the empty notice in preview and the sidebar title key", () => {
    const html = renderDoc(<DraftPage />, { path: "/drafts/abc" });
    expect(html).toContain("Content area — switch to Edit mode to add sections and body copy.");
    expect(html).toContain("This page was created in edit mode.");
    expectEdit(html, "nav-label-added-abc");
    expectEdit(html, "draft-abc-description");
    expect(html).not.toContain('data-edit-id="draft-abc-body"');
    expect(html).toContain("New page");
  });

  it("edits the heading and body in edit mode", () => {
    const html = renderDoc(<DraftPage />, { path: "/drafts/abc", editing: true });
    expectEdit(html, "draft-abc-section-title");
    expectEdit(html, "draft-abc-body");
    expect(html).toContain("contenteditable");
    expect(html).toContain("user-select:text");
    expect(html).not.toContain("switch to Edit mode to add sections");
  });

  it("renders saved body copy as a section in preview", () => {
    const html = renderDoc(<DraftPage />, {
      path: "/drafts/abc",
      edits: {
        "nav-label-added-abc": "Filters",
        "draft-abc-description": "How filters narrow a list.",
        "draft-abc-body": "Place filters above the results.",
      },
    });
    expect(html).toContain("Filters");
    expect(html).toContain("How filters narrow a list.");
    expect(html).toContain("Place filters above the results.");
    expect(html).toContain("Overview");
    expect(html).not.toContain("switch to Edit mode to add sections");
  });

  it("does not render saved draft copy after the page is removed", () => {
    const html = renderDoc(<DraftPage />, {
      path: "/drafts/abc",
      addedNavItems: [],
      edits: {
        "nav-label-added-abc": "Filters",
        "draft-abc-description": "How filters narrow a list.",
        "draft-abc-body": "Place filters above the results.",
      },
    });
    expect(html).toContain("Page removed");
    expect(html).toContain("This page is no longer in the documentation.");
    expect(html).not.toContain("Filters");
    expect(html).not.toContain("How filters narrow a list.");
    expect(html).not.toContain("Place filters above the results.");
    expect(html).not.toContain("This page was created in edit mode.");
  });
});

describe("ButtonPage", () => {
  const path = "/components/button";

  it("makes accessibility notes, prop descriptions, headings, and the callout editable", () => {
    const html = renderDoc(<ButtonPage />, { path });
    expectEdit(html, "button-title");
    expectEdit(html, "button-description");
    expectEdit(html, "button-section-variants-title");
    expectEdit(html, "button-section-variants-description");
    expectEdit(html, "button-prop-variant-description");
    expectEdit(html, "button-accessibility-item-0");
    expectEdit(html, "button-callout-variant-usage");
    expect(html).toContain("Controls the visual style of the button.");
    expect(html).toContain("Buttons render as &lt;button&gt; by default");
    expect(html).toContain("Use one primary button for the main action");
    expect(html).toContain(">Primary<");
    expect(html).not.toContain("contenteditable");
  });

  it("keeps the live preview in edit mode and marks the prose as editable text", () => {
    const html = renderDoc(<ButtonPage />, { path, editing: true });
    expect(html).toContain(">Primary<");
    expect(html).toContain("contenteditable");
    expect(html).toContain("user-select:text");
    expectEdit(html, "button-prop-loading-description");
    expectEdit(html, "button-accessibility-item-3");
  });
});

describe("other documentation pages", () => {
  it("wires installation, theming, colors, typography, spacing, and icons", () => {
    const installation = renderDoc(<InstallationPage />, { path: "/getting-started/installation" });
    expectEdit(installation, "installation-next-steps-item-0");
    expect(installation).toContain("Read the Theming guide");

    const theming = renderDoc(<ThemingPage />, { path: "/getting-started/theming" });
    expectEdit(theming, "theming-token-primary-usage");
    expectEdit(theming, "theming-section-how-it-works-title");
    expect(theming).toContain("Main interactive color");

    const colors = renderDoc(<ColorsPage />, { path: "/foundations/colors" });
    expectEdit(colors, "colors-group-base");
    expectEdit(colors, "colors-swatch-background");
    expectEdit(colors, "colors-palette-600");
    expectEdit(colors, "colors-section-semantic-tokens-title");

    const typography = renderDoc(<TypographyPage />, { path: "/foundations/typography" });
    expectEdit(typography, "typography-font-plus-jakarta-sans-name");
    expectEdit(typography, "typography-style-display-sample");
    expectEdit(typography, "typography-hierarchy-item-0");

    const spacing = renderDoc(<SpacingPage />, { path: "/foundations/spacing" });
    expectEdit(spacing, "spacing-use-1");
    expectEdit(spacing, "spacing-principles-item-0");
    expect(spacing).toContain("Icon-to-label gaps");

    const icons = renderDoc(<IconsPage />, { path: "/foundations/icons" });
    expectEdit(icons, "icons-library-hint");
    expectEdit(icons, "icons-guidelines-item-2");
    expect(icons).toContain("aria-label");
  });

  it("wires overview headings, cards, and the recent list", () => {
    const html = renderDoc(<OverviewPage />, { path: "/" });
    expectEdit(html, "overview-hero-title");
    expectEdit(html, "overview-explore-title");
    expectEdit(html, "overview-stat-label-components");
    expect(html).toContain("WCAG AA");
    expect(html).not.toContain("210+");
    expect(html).not.toContain("320+");
    expect(html).not.toContain("Version 2.6.0");
    expectEdit(html, "overview-link-components-title");
    expectEdit(html, "overview-link-colors-description");
    expectEdit(html, "overview-recent-title");
    expectEdit(html, "overview-update-dialog-note");
    expect(html).not.toContain("contenteditable");
  });

  it("wires a design-system homepage with the same nav keys as the sidebar", () => {
    localStorage.setItem("ds-active-segment", "mobile");
    const html = renderDoc(<SegmentLandingPage />, { path: "/mobile", segment: true });
    expect(html).toContain("Mobile Design System");
    expectEdit(html, "segment-mobile-title");
    expectEdit(html, "segment-mobile-description");
    expectEdit(html, "segment-mobile-jump-in");
    expectEdit(html, "nav-section-mobile-getting-started");
    expectEdit(html, "nav-label-/mobile/getting-started/setup");
  });

  it("leaves changelog releases as source text and edits the empty state", () => {
    const published = renderDoc(
      <ChangelogPage pageId="changelog-web" entries={WEB_CHANGELOG} systemLabel="Web" />,
      { path: "/changelog" },
    );
    expect(published).toContain("v2.16.0");
    expect(published).toContain("Every documentation page can be edited in edit mode");
    expectEdit(published, "changelog-web-title");
    expect(published).not.toContain('data-edit-id="changelog-web-v2-16-0"');

    const empty = renderDoc(
      <ChangelogPage pageId="changelog-mobile" entries={[]} systemLabel="Mobile" />,
      { path: "/mobile/changelog" },
    );
    expectEdit(empty, "changelog-mobile-empty");
    expect(empty).toContain("No releases published yet.");
  });

  it("does not render contenteditable unless edit mode is on", () => {
    const preview = renderDoc(<ButtonPage />, { path: "/components/button", editing: false });
    const editing = renderDoc(<ButtonPage />, { path: "/components/button", editing: true });
    expect(preview).not.toContain("contenteditable");
    expect(editing).toContain("contenteditable");
  });
});
