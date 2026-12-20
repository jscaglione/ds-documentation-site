import { describe, expect, it } from "vitest";
import "../../design-systems";
import { SEGMENTS } from "../components/segment-data";
import {
  hiddenNavKey,
  isUnavailableNavPath,
  normalizeNavPath,
  planAfterHidingNavItem,
  planAfterRemovingDraft,
  planAfterRemovingSection,
  redirectForUnavailableNavPath,
  survivingPathAfterRemoval,
  visibleNavPages,
} from "./navDeletion";

function segment(id: string) {
  const found = SEGMENTS.find(entry => entry.id === id);
  if (!found) throw new Error(`missing segment ${id}`);
  return found;
}

function emptyState(overrides: {
  hiddenNavItems?: string[];
  addedNavItems?: { id: string; sectionKey: string }[];
  activeSegmentId?: string;
} = {}) {
  return {
    hiddenNavItems: overrides.hiddenNavItems ?? [],
    addedNavItems: overrides.addedNavItems ?? [],
    activeSegmentId: overrides.activeSegmentId ?? "web",
  };
}

function sectionItems(segmentId: string, title: string) {
  const section = segment(segmentId).nav.find(entry => entry.title === title);
  if (!section) throw new Error(`missing ${title} in ${segmentId}`);
  return section.items;
}

describe("normalizeNavPath", () => {
  it("strips trailing slashes, query, hash, and the production folder prefix", () => {
    expect(normalizeNavPath("/components/button/")).toBe("/components/button");
    expect(normalizeNavPath("/components/button/?edit=1#top")).toBe("/components/button");
    expect(normalizeNavPath("/ds-documentation-site/components/button")).toBe("/components/button");
    expect(normalizeNavPath("/ds-documentation-site/")).toBe("/");
    expect(normalizeNavPath("/mobile/components/button/")).toBe("/mobile/components/button");
    expect(normalizeNavPath("/drafts/added-1/")).toBe("/drafts/added-1");
  });
});

describe("planAfterRemovingDraft", () => {
  it("navigates away with replace when the open draft is deleted", () => {
    const added = [
      { id: "keep-before", sectionKey: "web:Components" },
      { id: "gone", sectionKey: "web:Components" },
      { id: "keep-after", sectionKey: "web:Components" },
    ];
    const plan = planAfterRemovingDraft("/drafts/gone", "gone", emptyState({ addedNavItems: added }));
    expect(plan).toEqual({ to: "/drafts/keep-after", replace: true });
  });

  it("falls back to the previous draft in the same section", () => {
    const added = [
      { id: "keep-before", sectionKey: "web:Components" },
      { id: "gone", sectionKey: "web:Components" },
    ];
    const plan = planAfterRemovingDraft("/drafts/gone/", "gone", emptyState({ addedNavItems: added }));
    expect(plan).toEqual({ to: "/drafts/keep-before", replace: true });
  });

  it("uses the last built-in page in the section when the draft was last", () => {
    const items = sectionItems("web", "Components");
    const last = items[items.length - 1];
    const added = [{ id: "only", sectionKey: "web:Components" }];
    const plan = planAfterRemovingDraft("/drafts/only", "only", emptyState({ addedNavItems: added }));
    expect(plan).toEqual({ to: last.path, replace: true });
  });

  it("does not navigate when a different draft is deleted", () => {
    const added = [
      { id: "open", sectionKey: "web:Components" },
      { id: "other", sectionKey: "web:Components" },
    ];
    expect(planAfterRemovingDraft("/drafts/open", "other", emptyState({ addedNavItems: added }))).toBeNull();
  });

  it("lands on the owning design system's overview when that system has no other pages", () => {
    const mobile = segment("mobile");
    const hidden = mobile.nav.flatMap(section =>
      section.items.map(item => hiddenNavKey("mobile", item.path)),
    );
    const added = [{ id: "solo", sectionKey: "mobile:Components" }];
    const plan = planAfterRemovingDraft(
      "/drafts/solo",
      "solo",
      emptyState({ hiddenNavItems: hidden, addedNavItems: added, activeSegmentId: "mobile" }),
    );
    expect(plan?.replace).toBe(true);
    expect(plan?.to).toBe("/");
  });

  it("covers drafts on every design system", () => {
    for (const entry of SEGMENTS) {
      const added = [{ id: `${entry.id}-draft`, sectionKey: `${entry.id}:Components` }];
      const plan = planAfterRemovingDraft(
        `/drafts/${entry.id}-draft`,
        `${entry.id}-draft`,
        emptyState({ addedNavItems: added, activeSegmentId: entry.id }),
      );
      expect(plan?.replace).toBe(true);
      expect(plan?.to).toBeTruthy();
      expect(plan?.to).not.toBe(`/drafts/${entry.id}-draft`);
      const remaining = visibleNavPages(entry, [], []);
      expect(remaining.some(page => page.path === plan?.to) || plan?.to === entry.defaultPath || plan?.to === "/").toBe(true);
    }
  });
});

describe("planAfterHidingNavItem", () => {
  it("navigates away with replace when the open built-in page is removed", () => {
    const items = sectionItems("web", "Components");
    const button = items.find(item => item.path === "/components/button");
    if (!button) throw new Error("missing button");
    const index = items.indexOf(button);
    const next = items[index + 1];
    const plan = planAfterHidingNavItem("/components/button", "web", "/components/button", emptyState());
    expect(plan).toEqual({ to: next.path, replace: true });
  });

  it("uses the previous page when the last item in the section is removed", () => {
    const items = sectionItems("web", "Components");
    const last = items[items.length - 1];
    const previous = items[items.length - 2];
    const plan = planAfterHidingNavItem(last.path, "web", last.path, emptyState());
    expect(plan).toEqual({ to: previous.path, replace: true });
  });

  it("falls back to the design system overview when a section has no remaining pages", () => {
    const changelog = sectionItems("web", "Resources")[0];
    const plan = planAfterHidingNavItem(changelog.path, "web", changelog.path, emptyState());
    expect(plan).toEqual({ to: "/", replace: true });
  });

  it("matches trailing slashes and the production base path", () => {
    const plan = planAfterHidingNavItem(
      "/ds-documentation-site/components/button/",
      "web",
      "/components/button",
      emptyState(),
    );
    expect(plan?.replace).toBe(true);
    expect(plan?.to).not.toBe("/components/button");
  });

  it("does not navigate when a different built-in page is removed", () => {
    expect(
      planAfterHidingNavItem("/components/button", "web", "/components/card", emptyState()),
    ).toBeNull();
  });

  it("does not mutate the live hidden-item set while planning a redirect", () => {
    const hiddenNavItems = new Set<string>();
    planAfterHidingNavItem("/components/button", "web", "/components/button", {
      hiddenNavItems,
      addedNavItems: [],
    });
    expect(hiddenNavItems.size).toBe(0);
  });

  it("navigates away on Mobile, Marketing, Data, and Internal", () => {
    const cases = [
      ["mobile", "/mobile/components/button"],
      ["marketing", "/marketing/components/hero"],
      ["data", "/data/components/bar-chart"],
      ["internal", "/internal/components/form-builder"],
    ] as const;
    for (const [id, path] of cases) {
      const plan = planAfterHidingNavItem(path, id, path, emptyState({ activeSegmentId: id }));
      expect(plan?.replace).toBe(true);
      expect(plan?.to).toBeTruthy();
      expect(plan?.to).not.toBe(path);
    }
  });
});

describe("planAfterRemovingSection", () => {
  it("leaves a page that lived in the removed section", () => {
    const plan = planAfterRemovingSection(
      "/components/button",
      "web",
      "Components",
      emptyState(),
    );
    expect(plan?.replace).toBe(true);
    expect(plan?.to).toBeTruthy();
    expect(plan?.to.startsWith("/components/")).toBe(false);
  });

  it("does not navigate when the open page is in another section", () => {
    expect(
      planAfterRemovingSection("/getting-started/installation", "web", "Components", emptyState()),
    ).toBeNull();
  });
});

describe("direct visits to deleted pages", () => {
  it("redirects a missing draft instead of treating it as a live page", () => {
    const state = emptyState({ addedNavItems: [] });
    expect(isUnavailableNavPath("/drafts/missing", state)).toBe(true);
    const plan = redirectForUnavailableNavPath("/drafts/missing", state);
    expect(plan?.replace).toBe(true);
    expect(plan?.to).not.toBe("/drafts/missing");
    expect(plan?.to).toBe("/");
  });

  it("redirects a hidden built-in page to a surviving neighbor", () => {
    const state = emptyState({ hiddenNavItems: [hiddenNavKey("web", "/components/button")] });
    expect(isUnavailableNavPath("/components/button/", state)).toBe(true);
    const plan = redirectForUnavailableNavPath("/components/button/", state);
    expect(plan?.replace).toBe(true);
    expect(plan?.to).not.toBe("/components/button");
  });

  it("leaves a live draft and a visible built-in page alone", () => {
    const state = emptyState({
      addedNavItems: [{ id: "live", sectionKey: "web:Components" }],
    });
    expect(redirectForUnavailableNavPath("/drafts/live", state)).toBeNull();
    expect(redirectForUnavailableNavPath("/components/button", state)).toBeNull();
    expect(redirectForUnavailableNavPath("/components/drafts", state)).toBeNull();
    expect(redirectForUnavailableNavPath("/components/imported-widget", state)).toBeNull();
  });

  it("picks the next surviving page in the same section", () => {
    const items = sectionItems("marketing", "Components");
    const hero = items.find(item => item.path === "/marketing/components/hero")!;
    const next = items[items.indexOf(hero) + 1];
    expect(
      survivingPathAfterRemoval({
        removedPath: hero.path,
        sectionTitle: "Components",
        segment: segment("marketing"),
        hiddenNavItems: [hiddenNavKey("marketing", hero.path)],
        addedNavItems: [],
      }),
    ).toBe(next.path);
  });
});
