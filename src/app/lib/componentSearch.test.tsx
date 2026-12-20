import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import "../../design-systems";
import { SearchField, SearchResultsPanel } from "../components/ComponentSearch";
import { SEGMENTS } from "../components/segment-data";
import { EMPTY_DOC_STATE, listDocComponentsForSearch } from "./api";
import { DESIGN_SYSTEMS } from "../../design-systems";
import { seedWorkspace } from "./workspaceSetup";
import {
  applySearchKey,
  buildSearchIndex,
  importedFromRows,
  searchRecords,
  shortcutLabel,
  shouldSwitchSegment,
  typingFromTarget,
  variantKeywords,
  type SearchHit,
  type SearchKeyState,
} from "./componentSearch";
import { navLabelId, navSectionId, placeholderEditKeys } from "./docEdits";
import type { LabelReader } from "./navTrail";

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

function readFrom(edits: Record<string, string> = {}): LabelReader {
  return (id, fallback) => edits[id] ?? fallback;
}

function indexWith(
  edits: Record<string, string> = {},
  added: { id: string; sectionKey: string }[] = [],
  components: Parameters<typeof buildSearchIndex>[0]["components"] = [],
) {
  return buildSearchIndex({
    segments: SEGMENTS,
    read: readFrom(edits),
    addedNavItems: added,
    components,
  });
}

describe("search index", () => {
  it("finds a page in each design system", () => {
    const index = indexWith();
    const cases = [
      ["Button", "/components/button", "web", "Web", "Components"],
      ["SafeAreaView", "/mobile/components/safe-area", "mobile", "Mobile", "Components"],
      ["Pricing Table", "/marketing/components/pricing", "marketing", "Marketing", "Components"],
      ["Bar Chart", "/data/components/bar-chart", "data", "Data & Analytics", "Components"],
      ["FormBuilder", "/internal/components/form-builder", "internal", "Internal Tools", "Components"],
    ] as const;
    for (const [query, path, segmentId, segmentLabel, badge] of cases) {
      const hit = searchRecords(index, query)[0];
      expect(hit).toMatchObject({ path, segmentId, segmentLabel, badge, kind: "page" });
    }
  });

  it("ranks the web Button ahead of the same name in another system", () => {
    const hits = searchRecords(indexWith(), "Button");
    expect(hits[0]).toMatchObject({ path: "/components/button", segmentId: "web", badge: "Components" });
    expect(hits.some(hit => hit.path === "/mobile/components/button" && hit.segmentId === "mobile")).toBe(true);
  });

  it("uses a renamed sidebar label as the result title", () => {
    const index = indexWith({
      [navLabelId("/mobile/components/switch")]: "Flipper",
    });
    const hit = searchRecords(index, "Flipper")[0];
    expect(hit).toMatchObject({
      title: "Flipper",
      path: "/mobile/components/switch",
      segmentId: "mobile",
      segmentLabel: "Mobile",
    });
  });

  it("uses a renamed section as the badge and matches that name", () => {
    const index = indexWith({
      [navSectionId("marketing", "Components")]: "Blocks",
    });
    const hits = searchRecords(index, "Blocks");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(hit => hit.segmentId === "marketing" && hit.badge === "Blocks")).toBe(true);
    expect(hits.some(hit => hit.path === "/marketing/components/hero")).toBe(true);
    const hero = searchRecords(index, "Hero").find(hit => hit.path === "/marketing/components/hero");
    expect(hero?.badge).toBe("Blocks");
    expect(hero?.segmentLabel).toBe("Marketing");
  });

  it("matches an edited page title ahead of the original sidebar label", () => {
    const index = indexWith({ "button-title": "Payment button" });
    const hit = searchRecords(index, "Payment button")[0];
    expect(hit).toMatchObject({
      title: "Payment button",
      path: "/components/button",
      segmentId: "web",
    });
  });

  it("matches an edited description and ranks a title match above it", () => {
    const bar = placeholderEditKeys("/data/components/bar-chart");
    const index = indexWith({
      [bar.description]: "Quarterly revenue waterfall for finance reviews.",
      [navLabelId("/internal/components/form-builder")]: "Waterfall chart",
    });
    const hits = searchRecords(index, "waterfall");
    expect(hits[0]).toMatchObject({
      title: "Waterfall chart",
      path: "/internal/components/form-builder",
      segmentId: "internal",
    });
    const chart = hits.find(hit => hit.path === "/data/components/bar-chart");
    expect(chart?.snippet.toLowerCase()).toContain("waterfall");
    expect(chart && hits[0] && chart.score < hits[0].score).toBe(true);
  });

  it("matches edited built-in page copy and the overview title", () => {
    expect(searchRecords(indexWith(), "three steps")[0].path).toBe("/getting-started/installation");
    const index = indexWith({
      "installation-description": "Yarn and npm setup notes",
      "overview-hero-title": "Start with tokens",
    });
    expect(searchRecords(index, "Yarn and npm")[0].path).toBe("/getting-started/installation");
    expect(searchRecords(index, "three steps").some(hit => hit.path === "/getting-started/installation")).toBe(false);
    expect(searchRecords(index, "Start with tokens")[0]).toMatchObject({
      title: "Start with tokens",
      path: "/",
      segmentId: "web",
    });
  });

  it("omits a manually hidden page from search", () => {
    const index = buildSearchIndex({
      segments: SEGMENTS,
      read: readFrom(),
      addedNavItems: [],
      hiddenNavItems: ["web:/foundations/icons"],
    });
    expect(searchRecords(index, "Icons").some(hit => hit.path === "/foundations/icons")).toBe(false);
    expect(searchRecords(index, "Colors")[0]?.path).toBe("/foundations/colors");
  });

  it("excludes starter-scaffold hidden pages, including Icons and sample components", () => {
    const seeded = seedWorkspace({
      template: "starter",
      name: "Acme UI",
      theme: "system",
      current: EMPTY_DOC_STATE,
      systems: DESIGN_SYSTEMS,
    });
    const index = buildSearchIndex({
      segments: SEGMENTS,
      read: readFrom(seeded.edits),
      addedNavItems: seeded.addedNav,
      hiddenNavItems: seeded.hiddenNav,
    });
    expect(searchRecords(index, "Icons").some(hit => hit.path === "/foundations/icons")).toBe(false);
    expect(searchRecords(index, "Avatar").some(hit => hit.path === "/components/avatar")).toBe(false);
    expect(searchRecords(index, "Badge").some(hit => hit.path === "/components/badge")).toBe(false);
    expect(searchRecords(index, "Button").some(hit => hit.path === "/components/button")).toBe(false);
    expect(searchRecords(index, "Overview").some(hit => hit.path === "/")).toBe(true);
    expect(searchRecords(index, "Colors")[0]?.path).toBe("/foundations/colors");
    expect(searchRecords(index, "Typography")[0]?.path).toBe("/foundations/typography");
    expect(searchRecords(index, "Spacing")[0]?.path).toBe("/foundations/spacing");
    expect(searchRecords(index, "Installation")[0]?.path).toBe("/getting-started/installation");
  });

  it("indexes starter common components when the optional scaffold is on", () => {
    const seeded = seedWorkspace({
      template: "starter",
      name: "Acme UI",
      theme: "system",
      includeComponentScaffold: true,
      current: EMPTY_DOC_STATE,
      systems: DESIGN_SYSTEMS,
    });
    const index = buildSearchIndex({
      segments: SEGMENTS,
      read: readFrom(seeded.edits),
      addedNavItems: seeded.addedNav,
      hiddenNavItems: seeded.hiddenNav,
    });
    expect(searchRecords(index, "Button").some(hit => hit.path === "/components/button")).toBe(true);
    expect(searchRecords(index, "Input").some(hit => hit.path === "/components/input")).toBe(true);
    expect(searchRecords(index, "Tooltip").some(hit => hit.path === "/components/tooltip")).toBe(true);
    expect(searchRecords(index, "Avatar").some(hit => hit.path === "/components/avatar")).toBe(false);
    expect(searchRecords(index, "Slider").some(hit => hit.path === "/components/slider")).toBe(false);
    expect(searchRecords(index, "Icons").some(hit => hit.path === "/foundations/icons")).toBe(false);
    expect(searchRecords(index, "Colors")[0]?.path).toBe("/foundations/colors");
  });

  it("excludes blank-slate hidden pages while keeping Overview searchable", () => {
    const seeded = seedWorkspace({
      template: "blank",
      name: "Acme UI",
      theme: "light",
      current: EMPTY_DOC_STATE,
      systems: DESIGN_SYSTEMS,
    });
    const index = buildSearchIndex({
      segments: SEGMENTS,
      read: readFrom(seeded.edits),
      addedNavItems: seeded.addedNav,
      hiddenNavItems: seeded.hiddenNav,
    });
    expect(searchRecords(index, "Icons").some(hit => hit.path === "/foundations/icons")).toBe(false);
    expect(searchRecords(index, "Colors").some(hit => hit.path === "/foundations/colors")).toBe(false);
    expect(searchRecords(index, "Button").some(hit => hit.path === "/components/button")).toBe(false);
    expect(searchRecords(index, "Installation").some(hit => hit.path === "/getting-started/installation")).toBe(false);
    expect(searchRecords(index, "Changelog").some(hit => hit.path === "/changelog")).toBe(false);
    expect(searchRecords(index, "Overview").some(hit => hit.path === "/")).toBe(true);
  });

  it("includes an added draft page and its edited description", () => {
    const index = indexWith(
      {
        [navSectionId("mobile", "Components")]: "Controls",
        "nav-label-added-page-9": "Filters",
        "draft-page-9-description": "How filters narrow a list.",
      },
      [{ id: "page-9", sectionKey: "mobile:Components" }],
    );
    const byTitle = searchRecords(index, "Filters")[0];
    expect(byTitle).toMatchObject({
      kind: "draft",
      title: "Filters",
      path: "/drafts/page-9",
      segmentId: "mobile",
      segmentLabel: "Mobile",
      badge: "Draft",
    });
    const byDescription = searchRecords(index, "narrow a list")[0];
    expect(byDescription.path).toBe("/drafts/page-9");
    expect(byDescription.snippet.toLowerCase()).toContain("narrow a list");
    expect(shouldSwitchSegment("web", byTitle)).toBe(true);
    expect(shouldSwitchSegment("mobile", byTitle)).toBe(false);
  });

  it("matches imported components by title, overview, and variant names", () => {
    const keywords = variantKeywords(
      [{ name: "Elevation=Raised", properties: { Elevation: "Raised" } }],
      [{ name: "Padding", options: ["Sm", "Lg"], defaultValue: "Sm" }],
    );
    const index = indexWith(
      { [navLabelId("/components/badge")]: "Raised" },
      [],
      [{
        slug: "card-2",
        displayName: "Shadow Card",
        description: "A raised surface from Figma",
        body: "Use it for grouped content.",
        keywords,
      }],
    );
    expect(searchRecords(index, "Shadow Card")[0]).toMatchObject({
      kind: "imported",
      title: "Shadow Card",
      path: "/components/card-2",
      badge: "Imported",
      segmentLabel: "",
    });
    expect(searchRecords(index, "grouped content")[0].path).toBe("/components/card-2");
    const raised = searchRecords(index, "Raised");
    expect(raised[0]).toMatchObject({ path: "/components/badge", title: "Raised" });
    const imported = raised.find(hit => hit.path === "/components/card-2");
    expect(imported?.kind).toBe("imported");
    expect(imported?.snippet.toLowerCase()).toContain("raised");
    expect(imported && raised[0] && imported.score < raised[0].score).toBe(true);
    expect(searchRecords(index, "Elevation")[0].path).toBe("/components/card-2");
    expect(searchRecords(index, "Padding").some(hit => hit.path === "/components/card-2")).toBe(true);
  });

  it("returns no imported rows when the component list is empty or malformed", () => {
    expect(importedFromRows(null)).toEqual([]);
    expect(importedFromRows(undefined)).toEqual([]);
    expect(importedFromRows([])).toEqual([]);
    const rows = importedFromRows([
      null,
      { slug: "", display_name: "Nope" },
      { slug: "Not A Slug", display_name: "Nope" },
      {
        slug: "card",
        display_name: "Card",
        content: { overview: "A surface" },
        variants: [{ nodeId: "1:2", props: { Tone: "Danger" } }],
        props: [],
      },
    ]);
    expect(rows).toEqual([
      expect.objectContaining({
        slug: "card",
        displayName: "Card",
        description: "A surface",
        keywords: expect.arrayContaining(["Tone", "Danger"]),
      }),
    ]);
    const index = indexWith({}, [], []);
    expect(index.some(record => record.kind === "imported")).toBe(false);
    expect(searchRecords(index, "Button").length).toBeGreaterThan(0);
    expect(searchRecords(index, "Card")).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "imported" })]),
    );
  });

  it("returns an empty list for a blank query and for a query with no matches", () => {
    const index = indexWith();
    expect(searchRecords(index, "")).toEqual([]);
    expect(searchRecords(index, "   ")).toEqual([]);
    expect(searchRecords(index, "zzzz-not-a-real-page")).toEqual([]);
  });
});

describe("Supabase component list", () => {
  it("resolves to no rows when Supabase is unset", async () => {
    await expect(listDocComponentsForSearch()).resolves.toEqual([]);
  });
});

describe("search keyboard", () => {
  function press(state: SearchKeyState, key: string, extra: Partial<Parameters<typeof applySearchKey>[0]> = {}) {
    return applySearchKey({ key, inSearch: true, ...extra }, state);
  }

  it("focuses search from ⌘K and Ctrl+K unless another field is being typed in", () => {
    expect(applySearchKey({ key: "k", metaKey: true }, { open: false, activeIndex: -1, resultCount: 0 })).toEqual({ type: "focus" });
    expect(applySearchKey({ key: "K", ctrlKey: true }, { open: false, activeIndex: -1, resultCount: 0 })).toEqual({ type: "focus" });
    expect(applySearchKey(
      { key: "k", metaKey: true, typing: true, inSearch: false },
      { open: false, activeIndex: -1, resultCount: 0 },
    )).toEqual({ type: "none" });
    expect(applySearchKey(
      { key: "k", ctrlKey: true, typing: true, inSearch: true },
      { open: true, activeIndex: 0, resultCount: 3 },
    )).toEqual({ type: "focus" });
    expect(applySearchKey({ key: "k", altKey: true, metaKey: true }, { open: false, activeIndex: -1, resultCount: 0 })).toEqual({ type: "none" });
    expect(shortcutLabel("MacIntel")).toBe("⌘K");
    expect(shortcutLabel("Linux x86_64")).toBe("Ctrl+K");
    expect(typingFromTarget(null)).toEqual({ typing: false, inSearch: false });
    expect(typingFromTarget({ tagName: "INPUT", isContentEditable: false, getAttribute: () => null })).toEqual({ typing: true, inSearch: false });
    expect(typingFromTarget({
      tagName: "INPUT",
      getAttribute: name => (name === "data-component-search" ? "input" : null),
    })).toEqual({ typing: true, inSearch: true });
    expect(typingFromTarget({ tagName: "DIV", isContentEditable: true, getAttribute: () => null })).toEqual({ typing: true, inSearch: false });
  });

  it("moves the highlight with arrows, opens the highlighted result, and closes on Escape", () => {
    let state: SearchKeyState = { open: true, activeIndex: 0, resultCount: 3 };
    const down = press(state, "ArrowDown");
    expect(down).toEqual({ type: "move", index: 1 });
    state = { ...state, activeIndex: 1 };
    expect(press(state, "ArrowDown")).toEqual({ type: "move", index: 2 });
    state = { ...state, activeIndex: 2 };
    expect(press(state, "ArrowDown")).toEqual({ type: "move", index: 2 });
    expect(press(state, "ArrowUp")).toEqual({ type: "move", index: 1 });
    expect(press({ open: true, activeIndex: -1, resultCount: 3 }, "ArrowUp")).toEqual({ type: "move", index: 2 });
    expect(press({ open: true, activeIndex: 1, resultCount: 0 }, "ArrowDown")).toEqual({ type: "none" });
    expect(press(state, "Enter")).toEqual({ type: "choose", index: 2 });
    expect(press({ open: true, activeIndex: -1, resultCount: 3 }, "Enter")).toEqual({ type: "choose", index: 0 });
    expect(press({ open: false, activeIndex: 0, resultCount: 3 }, "Enter")).toEqual({ type: "none" });
    expect(press(state, "Enter", { isComposing: true })).toEqual({ type: "none" });
    expect(press(state, "Escape")).toEqual({ type: "close" });
    expect(applySearchKey({ key: "ArrowDown" }, state)).toEqual({ type: "none" });
  });
});

function panel(query: string, hits: SearchHit[], activeIndex = 0) {
  return renderToStaticMarkup(
    <SearchResultsPanel
      query={query}
      hits={hits}
      activeIndex={activeIndex}
      listId="search-list"
      placement="overlay"
      onHover={() => {}}
      onChoose={() => {}}
    />,
  );
}

describe("search results UI", () => {
  it("renders the owning system and section for a cross-system hit", () => {
    const hits = searchRecords(indexWith(), "SafeAreaView");
    const html = panel("SafeAreaView", hits, 0);
    expect(html).toContain("SafeAreaView");
    expect(html).toContain("Mobile");
    expect(html).toContain("Components");
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Enter to open");
  });

  it("renders an imported badge and a draft badge", () => {
    const index = indexWith(
      { "nav-label-added-audit": "Audit log" },
      [{ id: "audit", sectionKey: "internal:Components" }],
      [{
        slug: "menu-2",
        displayName: "Menu Set",
        description: "Imported menu",
        body: "",
        keywords: ["Compact"],
      }],
    );
    const imported = panel("Menu Set", searchRecords(index, "Menu Set"));
    expect(imported).toContain("Menu Set");
    expect(imported).toContain("Imported");
    expect(imported).not.toContain(">Web<");
    const draft = panel("Audit log", searchRecords(index, "Audit log"));
    expect(draft).toContain("Audit log");
    expect(draft).toContain("Draft");
    expect(draft).toContain("Internal Tools");
  });

  it("renders a helpful empty state when nothing matches", () => {
    const html = panel("zzzz-not-a-real-page", []);
    expect(html).toContain("No matches for “zzzz-not-a-real-page”");
    expect(html).toContain("Try a page name, a component, or part of a description.");
    expect(html).not.toContain("role=\"option\"");
  });

  it("renders the top-bar combobox and the shortcut chip", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SearchField variant="topbar" />
      </MemoryRouter>,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('placeholder="Search components, tokens…"');
    expect(html).toContain('data-component-search="input"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Ctrl+K");
  });

  it("renders the phone search field", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SearchField variant="sidebar" />
      </MemoryRouter>,
    );
    expect(html).toContain('placeholder="Search…"');
    expect(html).toContain('aria-label="Search"');
    expect(html).not.toContain("Ctrl+K");
  });
});
