import { describe, expect, it } from "vitest";
import "../../design-systems";
import { web } from "../../design-systems/web";
import {
  assignAddedPageSlug,
  contentKeyMatchesPage,
  pageAliases,
  renameAddedPageSlug,
  stablePageKey,
} from "./addedPageSlug";
import { hiddenTocIdsForPage, migrateDocStatePageKeys } from "./pageContent";
import type { DocState } from "./api";
import { placeholderEditKeys } from "./docEdits";
import { EMPTY_DOC_STATE } from "./api";

const systems = [web];

const premier = assignAddedPageSlug(
  { id: "added-1798558872781", sectionKey: "web:Components", published: true },
  "Premier Card",
  { systems, items: [] },
);

function state(overrides: Partial<DocState> = {}): DocState {
  return {
    ...EMPTY_DOC_STATE,
    addedNav: [premier],
    ...overrides,
  };
}

describe("pageAliases", () => {
  it("returns the current slug plus the legacy draft path", () => {
    expect(pageAliases(premier)).toEqual(expect.arrayContaining([
      "/components/premier-card",
      "/drafts/added-1798558872781",
    ]));
  });

  it("includes earlier draft slugs after a rename", () => {
    const created = assignAddedPageSlug(
      { id: "added-9", sectionKey: "web:Components", published: false },
      "New page",
      { systems, items: [] },
    );
    const renamed = renameAddedPageSlug(created, "Filter Bar", { systems, items: [created] });
    expect(pageAliases(renamed)).toEqual(expect.arrayContaining([
      "/components/filter-bar",
      "/components/new-page",
      "/drafts/added-9",
    ]));
  });
});

describe("path-keyed content reads", () => {
  it("matches a Figma block saved under /drafts/added-<id> on the slug page", () => {
    expect(contentKeyMatchesPage(
      "/drafts/added-1798558872781",
      "/components/premier-card",
      [premier],
    )).toBe(true);
  });

  it("matches a block saved under an earlier draft slug after a rename", () => {
    const created = assignAddedPageSlug(
      { id: "added-9", sectionKey: "web:Components", published: false },
      "New page",
      { systems, items: [] },
    );
    const renamed = renameAddedPageSlug(created, "Filter Bar", { systems, items: [created] });
    expect(contentKeyMatchesPage("/components/new-page", "/components/filter-bar", [renamed])).toBe(true);
    expect(contentKeyMatchesPage("/drafts/added-9", "/components/filter-bar", [renamed])).toBe(true);
  });

  it("does not show blocks for pages that no longer exist", () => {
    expect(contentKeyMatchesPage(
      "/drafts/added-1798558651100",
      "/components/premier-card",
      [premier],
    )).toBe(false);
  });

  it("leaves built-in pages matching only their own path", () => {
    expect(contentKeyMatchesPage("/components/button", "/components/button", [premier])).toBe(true);
    expect(contentKeyMatchesPage("/components/button", "/components/premier-card", [premier])).toBe(false);
    expect(contentKeyMatchesPage("/drafts/added-1798558872781", "/components/button", [premier])).toBe(false);
    expect(stablePageKey("/components/button", [premier])).toBe("/components/button");
    expect(stablePageKey("/components/premier-card", [premier])).toBe("added-1798558872781");
  });

  it("treats hidden TOC ids saved under a legacy path as hidden on the slug page", () => {
    const legacyBody = placeholderEditKeys("/drafts/added-1798558872781").body;
    const currentBody = placeholderEditKeys("/components/premier-card").body;
    const hidden = hiddenTocIdsForPage([legacyBody], "/components/premier-card", [premier]);
    expect(hidden.has(currentBody)).toBe(true);
  });
});

describe("editor save migration", () => {
  it("rewrites legacy pageIds to the stable added-page id", () => {
    const migrated = migrateDocStatePageKeys(state({
      figmaBlocks: [{
        id: "figma-1798558886833",
        pageId: "/drafts/added-1798558872781",
        url: "https://www.figma.com/design/Abc/File?node-id=1-2",
        height: 560,
      }],
      storybookBlocks: [{
        id: "storybook-1",
        pageId: "/drafts/added-1798558872781",
        origin: "https://storybook.example",
        storyId: "card--premier",
        viewMode: "story",
        sourceUrl: "https://storybook.example/?path=/story/card--premier",
        height: 420,
      }],
    }));
    expect(migrated.figmaBlocks[0]?.pageId).toBe("added-1798558872781");
    expect(migrated.storybookBlocks[0]?.pageId).toBe("added-1798558872781");
  });

  it("rewrites a block saved under an earlier draft slug", () => {
    const created = assignAddedPageSlug(
      { id: "added-9", sectionKey: "web:Components", published: false },
      "New page",
      { systems, items: [] },
    );
    const renamed = renameAddedPageSlug(created, "Filter Bar", { systems, items: [created] });
    const migrated = migrateDocStatePageKeys({
      ...EMPTY_DOC_STATE,
      addedNav: [renamed],
      figmaBlocks: [{
        id: "figma-1",
        pageId: "/components/new-page",
        url: "https://www.figma.com/design/Abc/File?node-id=1-2",
        height: 560,
      }],
    });
    expect(migrated.figmaBlocks[0]?.pageId).toBe("added-9");
  });

  it("leaves orphaned-page blocks and built-in page blocks unchanged", () => {
    const migrated = migrateDocStatePageKeys(state({
      figmaBlocks: [
        {
          id: "figma-1798558747971",
          pageId: "/drafts/added-1798558651100",
          url: "https://www.figma.com/design/Abc/File?node-id=1-2",
          height: 560,
        },
        {
          id: "figma-button",
          pageId: "/components/button",
          url: "https://www.figma.com/design/Abc/File?node-id=1-2",
          height: 560,
        },
      ],
    }));
    expect(migrated.figmaBlocks.map(block => block.pageId)).toEqual([
      "/drafts/added-1798558651100",
      "/components/button",
    ]);
  });

  it("is idempotent", () => {
    const once = migrateDocStatePageKeys(state({
      figmaBlocks: [{
        id: "figma-1798558886833",
        pageId: "/drafts/added-1798558872781",
        url: "https://www.figma.com/design/Abc/File?node-id=1-2",
        height: 560,
      }],
    }));
    const twice = migrateDocStatePageKeys(once);
    expect(twice.figmaBlocks[0]?.pageId).toBe("added-1798558872781");
    expect(twice).toEqual(once);
  });
});
