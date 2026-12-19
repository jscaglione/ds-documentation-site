import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import "../../design-systems";
import { SEGMENTS } from "../components/segment-data";
import { EditModeContext } from "../contexts/EditModeContext";
import { SegmentProvider } from "../contexts/SegmentContext";
import { BreadcrumbNav, PageNavigation } from "../components/DocTrail";
import { TopBar } from "../components/TopBar";
import { navLabelId, navSectionId } from "./docEdits";
import {
  breadcrumbTrail,
  isSidebarDraftPath,
  pageNeighbors,
  sectionLabelForPath,
  segmentForNavigation,
  type LabelReader,
} from "./navTrail";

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

function readFrom(edits: Record<string, string>): LabelReader {
  return (id, fallback) => (Object.prototype.hasOwnProperty.call(edits, id) ? edits[id] : fallback);
}

function segment(id: string) {
  const found = SEGMENTS.find(entry => entry.id === id);
  if (!found) throw new Error(`missing segment ${id}`);
  return found;
}

function pageIn(id: string) {
  const nav = segment(id).nav;
  const section = nav.find(entry => entry.items.some(item => item.path !== "/"));
  if (!section) throw new Error(`missing section in ${id}`);
  const item = section.items.find(entry => entry.path !== "/")!;
  return { nav, section, item };
}

describe("breadcrumbTrail", () => {
  it("keeps the source labels when nothing has been renamed", () => {
    const web = segment("web");
    expect(breadcrumbTrail("/components/button", "web", web.nav, [], readFrom({}))).toEqual([
      { label: "Components", path: "#" },
      { label: "Button", path: "/components/button" },
    ]);
  });

  it("shows renamed page and section labels for every design system", () => {
    for (const entry of SEGMENTS) {
      const { nav, section, item } = pageIn(entry.id);
      const edits = {
        [navSectionId(entry.id, section.title)]: `${section.title} (edited)`,
        [navLabelId(item.path)]: `${item.label} (edited)`,
      };
      expect(breadcrumbTrail(item.path, entry.id, nav, [], readFrom(edits)).map(crumb => crumb.label)).toEqual([
        `${section.title} (edited)`,
        `${item.label} (edited)`,
      ]);
      expect(sectionLabelForPath(item.path, entry.id, nav, [], readFrom(edits))).toBe(`${section.title} (edited)`);
    }
    expect(SEGMENTS.map(entry => entry.id)).toEqual(["web", "mobile", "marketing", "data", "internal"]);
  });

  it("renames the home crumb without adding a parent section", () => {
    const web = segment("web");
    const edits = {
      [navLabelId("/")]: "Start here",
      [navSectionId("web", "Getting Started")]: "Welcome",
    };
    expect(breadcrumbTrail("/", "web", web.nav, [], readFrom(edits))).toEqual([
      { label: "Start here", path: "/" },
    ]);
    expect(sectionLabelForPath("/", "web", web.nav, [], readFrom(edits))).toBe("Welcome");
  });

  it("shows a renamed draft under its renamed section", () => {
    const mobile = segment("mobile");
    const added = [{ id: "page-9", sectionKey: "mobile:Components" }];
    const edits = {
      [navSectionId("mobile", "Components")]: "Controls",
      "nav-label-added-page-9": "Filters",
    };
    expect(breadcrumbTrail("/drafts/page-9", "mobile", mobile.nav, added, readFrom(edits))).toEqual([
      { label: "Controls", path: "#" },
      { label: "Filters", path: "/drafts/page-9" },
    ]);
    expect(sectionLabelForPath("/drafts/page-9", "mobile", mobile.nav, added, readFrom(edits))).toBe("Controls");
  });

  it("reads a draft section from its section key when the active system differs", () => {
    const web = segment("web");
    const added = [{ id: "hero", sectionKey: "marketing:Getting Started" }];
    const edits = {
      [navSectionId("marketing", "Getting Started")]: "Launch",
      "nav-label-added-hero": "Hero",
    };
    expect(breadcrumbTrail("/drafts/hero", "web", web.nav, added, readFrom(edits)).map(crumb => crumb.label)).toEqual([
      "Launch",
      "Hero",
    ]);
  });

  it("uses New page until a draft is renamed, and keeps a cleared name", () => {
    const data = segment("data");
    const added = [{ id: "blank", sectionKey: "data:Components" }];
    expect(breadcrumbTrail("/drafts/blank", "data", data.nav, added, readFrom({})).map(crumb => crumb.label)).toEqual([
      "Components",
      "New page",
    ]);
    const cleared = breadcrumbTrail(
      "/components/button",
      "web",
      segment("web").nav,
      [],
      readFrom({ [navLabelId("/components/button")]: "" }),
    );
    expect(cleared[1].label).toBe("");
  });

  it("returns no crumbs for a path outside the nav and the added pages", () => {
    expect(breadcrumbTrail("/components/drafts", "web", segment("web").nav, [], readFrom({}))).toEqual([]);
    expect(sectionLabelForPath("/components/drafts", "web", segment("web").nav, [], readFrom({}))).toBe("");
  });
});

describe("pageNeighbors", () => {
  it("uses edited names for the previous and next pages", () => {
    const web = segment("web");
    const items = web.nav.flatMap(section => section.items);
    const button = items.find(item => item.path === "/components/button");
    if (!button) throw new Error("missing button");
    const index = items.indexOf(button);
    const prev = items[index - 1];
    const next = items[index + 1];
    const edits = {
      [navLabelId(prev.path)]: "Before",
      [navLabelId(next.path)]: "After",
      [navLabelId(button.path)]: "Action",
    };
    expect(pageNeighbors(button.path, web.nav, readFrom(edits))).toEqual({
      prev: { label: "Before", path: prev.path },
      next: { label: "After", path: next.path },
    });
  });

  it("has no neighbors for a draft or other path that is not in the nav", () => {
    const web = segment("web");
    expect(pageNeighbors("/drafts/page-9", web.nav, readFrom({}))).toEqual({ prev: null, next: null });
    expect(pageNeighbors("/components/not-a-page", web.nav, readFrom({}))).toEqual({ prev: null, next: null });
  });
});

describe("segmentForNavigation", () => {
  it("keeps the current design system on a sidebar draft", () => {
    const mobile = { id: "mobile" };
    const web = { id: "web" };
    expect(isSidebarDraftPath("/drafts/page-9")).toBe(true);
    expect(isSidebarDraftPath("/drafts/page-9?edit=1")).toBe(true);
    expect(isSidebarDraftPath("/mobile/components/button")).toBe(false);
    expect(segmentForNavigation("/drafts/page-9", web, mobile)).toBe(mobile);
    expect(segmentForNavigation("/data/components/table", { id: "data" }, web).id).toBe("data");
  });
});

function renderTrail(node: ReactElement, path: string, edits: Record<string, string>, added: { id: string; sectionKey: string }[] = []) {
  const value = {
    isEditing: false,
    setIsEditing: () => {},
    getContent: readFrom(edits),
    setContent: () => {},
    addedNavItems: added,
    storybookBlocks: [],
  };
  return renderToStaticMarkup(
    <EditModeContext.Provider value={value as never}>
      <MemoryRouter initialEntries={[path]}>
        <SegmentProvider>{node}</SegmentProvider>
      </MemoryRouter>
    </EditModeContext.Provider>,
  );
}

describe("breadcrumb and neighbor UI", () => {
  it("renders a renamed page and its renamed section in the trail", () => {
    localStorage.setItem("ds-active-segment", "web");
    const html = renderTrail(<BreadcrumbNav />, "/components/button", {
      [navSectionId("web", "Components")]: "UI Kit",
      [navLabelId("/components/button")]: "Action",
    });
    expect(html).toContain("UI Kit");
    expect(html).toContain("Action");
    expect(html).not.toContain(">Components<");
    expect(html).not.toContain(">Button<");
  });

  it("renders a renamed draft trail on another design system", () => {
    localStorage.setItem("ds-active-segment", "internal");
    const html = renderTrail(
      <BreadcrumbNav />,
      "/drafts/audit",
      {
        [navSectionId("internal", "Components")]: "Admin UI",
        "nav-label-added-audit": "Audit log",
      },
      [{ id: "audit", sectionKey: "internal:Components" }],
    );
    expect(html).toContain("Admin UI");
    expect(html).toContain("Audit log");
    expect(html).not.toContain(">Components<");
    expect(html).not.toContain(">New page<");
  });

  it("renders edited previous and next labels", () => {
    localStorage.setItem("ds-active-segment", "web");
    const items = segment("web").nav.flatMap(section => section.items);
    const button = items.find(item => item.path === "/components/button")!;
    const index = items.indexOf(button);
    const html = renderTrail(<PageNavigation pathname="/components/button" />, "/components/button", {
      [navLabelId(items[index - 1].path)]: "Before",
      [navLabelId(items[index + 1].path)]: "After",
    });
    expect(html).toContain("Before");
    expect(html).toContain("After");
    expect(html).toContain("← Previous");
    expect(html).toContain("Next →");
    expect(html).not.toContain(items[index - 1].label);
    expect(html).not.toContain(items[index + 1].label);
  });

  it("renders the renamed section in the phone header", () => {
    const label = sectionLabelForPath(
      "/mobile/components/button",
      "mobile",
      segment("mobile").nav,
      [],
      readFrom({ [navSectionId("mobile", "Components")]: "Controls" }),
    );
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TopBar onMobileMenuToggle={() => {}} isMobileMenuOpen={false} sectionLabel={label} />
      </MemoryRouter>,
    );
    expect(label).toBe("Controls");
    expect(html).toContain("Controls");
    expect(html).not.toContain(">Components<");
  });
});
