import { createElement, createRef, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import "../../design-systems";
import { setDesignSystems } from "../../design-systems/catalog";
import { web } from "../../design-systems/web";
import { mobile } from "../../design-systems/mobile";
import { marketing } from "../../design-systems/marketing";
import { data } from "../../design-systems/data";
import { internal } from "../../design-systems/internal";
import { AuthContext } from "../contexts/AuthContext";
import { EditModeContext } from "../contexts/EditModeContext";
import { SegmentProvider } from "../contexts/SegmentContext";
import { Sidebar } from "../components/Sidebar";
import { BreadcrumbNav, PageNavigation } from "../components/DocTrail";
import { addNavigationSection, defaultMainNavigation, isMutationError } from "./mainNavigation";
import { resolveNavigation } from "./resolveNavigation";
import {
  ADDED_NAV_GROUPS_KEY,
  addedNavGroupsFromEdits,
  mergeNavWithAddedGroups,
  parseAddedNavGroups,
  planAddGroup,
  planAddPage,
  pruneEmptyAddedGroups,
  removeAddedNavGroup,
  sectionHasVisiblePages,
  serializeAddedNavGroups,
} from "./addedNavGroups";
import { breadcrumbTrail, pageNeighbors, type LabelReader } from "./navTrail";
import { buildSearchIndex, searchRecords } from "./componentSearch";
import { draftEditKeys, navLabelId } from "./docEdits";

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

afterEach(() => {
  setDesignSystems([web, mobile, marketing, data, internal]);
});

function readFrom(edits: Record<string, string>): LabelReader {
  return (id, fallback) => (Object.prototype.hasOwnProperty.call(edits, id) ? edits[id] : fallback);
}

function blankSection() {
  const added = addNavigationSection(defaultMainNavigation(), {
    id: "custom-sandbox",
    label: "Sandbox",
    slug: "sandbox",
    templateId: "blank",
  });
  if (isMutationError(added)) throw new Error(added.error);
  const resolved = resolveNavigation(added);
  setDesignSystems(resolved.visible, resolved.all);
  const system = resolved.all.find(entry => entry.id === "custom-sandbox");
  if (!system) throw new Error("missing blank section");
  return system;
}

const authValue = {
  session: { user: { id: "editor" } },
  profile: { role: "editor" },
  role: "editor",
  loading: false,
  canEdit: true,
  isAdmin: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  signIn: async () => {},
  signUp: async () => ({ needsConfirmation: false }),
  signOut: async () => {},
};

function renderSidebar(options: {
  path?: string;
  editing?: boolean;
  edits?: Record<string, string>;
  addedNavItems?: { id: string; sectionKey: string }[];
  hiddenNavItems?: string[];
}) {
  const edits = options.edits ?? {};
  const groups = addedNavGroupsFromEdits(edits);
  const editValue = {
    isEditing: options.editing ?? false,
    setIsEditing: () => {},
    getContent: readFrom(edits),
    setContent: () => {},
    hiddenNavItems: new Set(options.hiddenNavItems ?? []),
    addedNavItems: options.addedNavItems ?? [],
    addedNavGroups: groups,
    addNavItem: () => "added-1",
    addNavGroup: () => "Pages",
    removeAddedNavItem: () => {},
    hideNavItem: () => {},
    storybookBlocks: [],
    loading: false,
  };
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      { value: authValue as never },
      createElement(
        EditModeContext.Provider,
        { value: editValue as never },
        createElement(
          MemoryRouter,
          { initialEntries: [options.path ?? "/sandbox"] },
          createElement(
            SegmentProvider,
            null,
            createElement(Sidebar, {
              layout: "full",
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
  );
}

function renderTrail(node: ReactElement, path: string, edits: Record<string, string>, added: { id: string; sectionKey: string }[]) {
  const value = {
    isEditing: false,
    setIsEditing: () => {},
    getContent: readFrom(edits),
    setContent: () => {},
    addedNavItems: added,
    hiddenNavItems: new Set<string>(),
    storybookBlocks: [],
  };
  return renderToStaticMarkup(
    createElement(
      EditModeContext.Provider,
      { value: value as never },
      createElement(MemoryRouter, { initialEntries: [path] }, createElement(SegmentProvider, null, node)),
    ),
  );
}

describe("added nav groups", () => {
  it("round-trips groups through the doc_state edits payload", () => {
    const groups = [
      { segmentId: "custom-sandbox", title: "Pages" },
      { segmentId: "custom-sandbox", title: "Guides" },
    ];
    const raw = serializeAddedNavGroups(groups);
    expect(parseAddedNavGroups(raw)).toEqual(groups);
    expect(addedNavGroupsFromEdits({ [ADDED_NAV_GROUPS_KEY]: raw })).toEqual(groups);
    expect(parseAddedNavGroups("not-json")).toEqual([]);
  });

  it("creates a default Pages group when adding the first page to a Blank section", () => {
    const plan = planAddPage({
      segmentId: "custom-sandbox",
      nav: [],
      groups: [],
    });
    expect(plan.createdGroup).toBe(true);
    expect(plan.sectionTitle).toBe("Pages");
    expect(plan.groups).toEqual([{ segmentId: "custom-sandbox", title: "Pages" }]);
  });

  it("adds a uniquely named group and merges it into an empty nav", () => {
    const first = planAddGroup({ segmentId: "custom-sandbox", nav: [], groups: [], title: "New group" });
    const second = planAddGroup({
      segmentId: "custom-sandbox",
      nav: [],
      groups: first.groups,
      title: "New group",
    });
    expect(first.sectionTitle).toBe("New group");
    expect(second.sectionTitle).toBe("New group 2");
    expect(mergeNavWithAddedGroups([], "custom-sandbox", second.groups).map(section => section.title)).toEqual([
      "New group",
      "New group 2",
    ]);
  });

  it("treats a section as empty when every built-in page is hidden and no drafts remain", () => {
    const nav = [{ title: "Components", items: [{ label: "Button", path: "/components/button" }] }];
    expect(sectionHasVisiblePages({
      segmentId: "web",
      nav,
      hiddenNavItems: ["web:/components/button"],
      addedNavItems: [],
    })).toBe(false);
    expect(sectionHasVisiblePages({
      segmentId: "web",
      nav,
      hiddenNavItems: ["web:/components/button"],
      addedNavItems: [{ id: "draft-1", sectionKey: "web:Components" }],
    })).toBe(true);
  });

  it("drops an added group after its last page is removed", () => {
    const groups = [
      { segmentId: "custom-sandbox", title: "Pages" },
      { segmentId: "custom-sandbox", title: "Guides" },
    ];
    expect(pruneEmptyAddedGroups(groups, [{ id: "draft-1", sectionKey: "custom-sandbox:Guides" }])).toEqual([
      { segmentId: "custom-sandbox", title: "Guides" },
    ]);
    expect(removeAddedNavGroup(groups, "custom-sandbox", "Pages")).toEqual([
      { segmentId: "custom-sandbox", title: "Guides" },
    ]);
  });
});

describe("blank section sidebar empty state", () => {
  it("shows Add page and Add group in Edit Mode when a Blank section has no pages", () => {
    blankSection();
    localStorage.setItem("ds-active-segment", "custom-sandbox");
    const html = renderSidebar({ path: "/sandbox", editing: true });
    expect(html).toContain("This section has no pages yet.");
    expect(html).toContain("+ Add page");
    expect(html).toContain("+ Add group");
  });

  it("keeps the empty-state actions after the last added page is removed", () => {
    blankSection();
    localStorage.setItem("ds-active-segment", "custom-sandbox");
    const html = renderSidebar({
      path: "/sandbox",
      editing: true,
      edits: {
        [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups([{ segmentId: "custom-sandbox", title: "Pages" }]),
      },
      addedNavItems: [],
    });
    expect(html).toContain("This section has no pages yet.");
    expect(html).toContain("+ Add page");
  });

  it("hides the empty state once a draft page exists", () => {
    blankSection();
    localStorage.setItem("ds-active-segment", "custom-sandbox");
    const html = renderSidebar({
      path: "/sandbox",
      editing: true,
      edits: {
        [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups([{ segmentId: "custom-sandbox", title: "Pages" }]),
        "nav-label-added-draft-1": "Intro",
      },
      addedNavItems: [{ id: "draft-1", sectionKey: "custom-sandbox:Pages" }],
    });
    expect(html).not.toContain("This section has no pages yet.");
    expect(html).toContain("Intro");
    expect(html).toContain("Add page");
  });
});

describe("blank section routing, trail, search, rename, and delete", () => {
  it("builds breadcrumbs and prev/next for drafts in an added group", () => {
    const system = blankSection();
    const nav = mergeNavWithAddedGroups(system.nav, system.id, [{ segmentId: system.id, title: "Pages" }]);
    const added = [
      { id: "draft-1", sectionKey: "custom-sandbox:Pages" },
      { id: "draft-2", sectionKey: "custom-sandbox:Pages" },
    ];
    const edits = {
      "nav-label-added-draft-1": "Intro",
      "nav-label-added-draft-2": "Setup",
    };
    expect(breadcrumbTrail("/drafts/draft-2", system.id, nav, added, readFrom(edits))).toEqual([
      { label: "Pages", path: "#" },
      { label: "Setup", path: "/drafts/draft-2" },
    ]);
    expect(pageNeighbors("/drafts/draft-1", nav, readFrom(edits), added, system.id)).toEqual({
      prev: null,
      next: { label: "Setup", path: "/drafts/draft-2" },
    });
    expect(pageNeighbors("/drafts/draft-2", nav, readFrom(edits), added, system.id)).toEqual({
      prev: { label: "Intro", path: "/drafts/draft-1" },
      next: null,
    });
  });

  it("renders draft breadcrumbs and neighbors in the docs chrome", () => {
    blankSection();
    localStorage.setItem("ds-active-segment", "custom-sandbox");
    const edits = {
      [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups([{ segmentId: "custom-sandbox", title: "Pages" }]),
      "nav-label-added-draft-1": "Intro",
      "nav-label-added-draft-2": "Setup",
    };
    const added = [
      { id: "draft-1", sectionKey: "custom-sandbox:Pages" },
      { id: "draft-2", sectionKey: "custom-sandbox:Pages" },
    ];
    const crumbs = renderTrail(createElement(BreadcrumbNav), "/drafts/draft-2", edits, added);
    expect(crumbs).toContain("Pages");
    expect(crumbs).toContain("Setup");
    const neighbors = renderTrail(createElement(PageNavigation, { pathname: "/drafts/draft-2" }), "/drafts/draft-2", edits, added);
    expect(neighbors).toContain("Intro");
  });

  it("indexes a renamed draft in a visible Blank section and drops it after delete", () => {
    const system = blankSection();
    const added = [{ id: "draft-1", sectionKey: "custom-sandbox:Pages" }];
    const edits = {
      [ADDED_NAV_GROUPS_KEY]: serializeAddedNavGroups([{ segmentId: system.id, title: "Pages" }]),
      [draftEditKeys("draft-1").title]: "Sandbox intro",
      [navLabelId("/drafts/draft-1")]: "Sandbox intro",
    };
    const index = buildSearchIndex({
      segments: [system],
      read: readFrom(edits),
      addedNavItems: added,
    });
    expect(searchRecords(index, "Sandbox intro")[0]).toMatchObject({
      path: "/drafts/draft-1",
      segmentId: "custom-sandbox",
      kind: "draft",
    });
    const afterDelete = buildSearchIndex({
      segments: [system],
      read: readFrom(edits),
      addedNavItems: [],
    });
    expect(searchRecords(afterDelete, "Sandbox intro")).toEqual([]);
  });

  it("does not index drafts that belong to a hidden section", () => {
    const system = blankSection();
    const index = buildSearchIndex({
      segments: [web],
      read: readFrom({ [draftEditKeys("draft-1").title]: "Hidden draft" }),
      addedNavItems: [{ id: "draft-1", sectionKey: `${system.id}:Pages` }],
    });
    expect(searchRecords(index, "Hidden draft")).toEqual([]);
  });
});
