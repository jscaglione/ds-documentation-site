import { describe, expect, it } from "vitest";
import {
  NAV_ORDER_KEY,
  applyGroupOrder,
  buildSidebarTree,
  draftPageRef,
  emptyNavOrder,
  moveNavGroup,
  moveNavPage,
  navOrderFromEdits,
  orderedSectionPages,
  parseNavOrder,
  reorderNavGroup,
  reorderNavPage,
  serializeNavOrder,
} from "./navOrder";
import { resolveSegmentNav } from "./addedNavGroups";

const nav = [
  {
    title: "Getting Started",
    items: [
      { label: "Overview", path: "/" },
      { label: "Installation", path: "/getting-started/installation" },
    ],
  },
  {
    title: "Foundations",
    items: [
      { label: "Colors", path: "/foundations/colors" },
      { label: "Typography", path: "/foundations/typography" },
    ],
  },
  {
    title: "Components",
    items: [
      { label: "Button", path: "/components/button" },
      { label: "Dialog", path: "/components/dialog" },
    ],
  },
];

describe("nav order persistence", () => {
  it("round-trips group and page order through doc_state edits", () => {
    const order = {
      groups: { web: ["Components", "Foundations", "Getting Started"] },
      pages: { "web:Components": ["/components/dialog", "/components/button", draftPageRef("draft-1")] },
    };
    const raw = serializeNavOrder(order);
    expect(parseNavOrder(raw)).toEqual(order);
    expect(navOrderFromEdits({ [NAV_ORDER_KEY]: raw })).toEqual(order);
    expect(parseNavOrder("not-json")).toEqual(emptyNavOrder());
  });
});

describe("reordering groups", () => {
  it("moves a group up and down and keeps unknown groups at the end", () => {
    const moved = moveNavGroup(emptyNavOrder(), "web", nav.map(section => section.title), "Components", "up");
    expect(applyGroupOrder(nav, "web", moved).map(section => section.title)).toEqual([
      "Getting Started",
      "Components",
      "Foundations",
    ]);
    const down = moveNavGroup(moved, "web", ["Getting Started", "Components", "Foundations"], "Getting Started", "down");
    expect(resolveSegmentNav(nav, "web", [], down).map(section => section.title)).toEqual([
      "Components",
      "Getting Started",
      "Foundations",
    ]);
  });

  it("reorders groups by drag target and includes added groups", () => {
    const groups = [{ segmentId: "web", title: "Pages" }];
    const merged = resolveSegmentNav(nav, "web", groups, emptyNavOrder());
    expect(merged.map(section => section.title)).toEqual([
      "Getting Started",
      "Foundations",
      "Components",
      "Pages",
    ]);
    const next = reorderNavGroup(
      emptyNavOrder(),
      "web",
      merged.map(section => section.title),
      "Pages",
      "Getting Started",
    );
    expect(resolveSegmentNav(nav, "web", groups, next).map(section => section.title)).toEqual([
      "Pages",
      "Getting Started",
      "Foundations",
      "Components",
    ]);
  });
});

describe("reordering pages", () => {
  it("moves a built-in page within its group", () => {
    const section = nav[2];
    const refs = orderedSectionPages("web", section, [], emptyNavOrder()).map(page => page.ref);
    const moved = moveNavPage(emptyNavOrder(), "web", "Components", refs, "/components/dialog", "up");
    expect(orderedSectionPages("web", section, [], moved).map(page => page.ref)).toEqual([
      "/components/dialog",
      "/components/button",
    ]);
  });

  it("moves a draft above a built-in page and keeps that order in the tree", () => {
    const section = nav[2];
    const added = [{ id: "draft-1", sectionKey: "web:Components" }];
    const refs = orderedSectionPages("web", section, added, emptyNavOrder()).map(page => page.ref);
    expect(refs).toEqual(["/components/button", "/components/dialog", "draft:draft-1"]);
    const moved = moveNavPage(emptyNavOrder(), "web", "Components", refs, "draft:draft-1", "up");
    const again = moveNavPage(moved, "web", "Components", orderedSectionPages("web", section, added, moved).map(page => page.ref), "draft:draft-1", "up");
    expect(buildSidebarTree({ nav, segmentId: "web", addedNavItems: added, order: again })
      .find(entry => entry.title === "Components")
      ?.pages.map(page => page.ref)).toEqual([
      "draft:draft-1",
      "/components/button",
      "/components/dialog",
    ]);
  });

  it("reorders pages by dropping onto another page", () => {
    const section = nav[1];
    const refs = orderedSectionPages("web", section, [], emptyNavOrder()).map(page => page.ref);
    const next = reorderNavPage(emptyNavOrder(), "web", "Foundations", refs, "/foundations/typography", "/foundations/colors");
    expect(orderedSectionPages("web", section, [], next).map(page => page.ref)).toEqual([
      "/foundations/typography",
      "/foundations/colors",
    ]);
  });
});
