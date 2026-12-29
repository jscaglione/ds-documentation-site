import { describe, expect, it } from "vitest";
import "../../design-systems";
import { web } from "../../design-systems/web";
import { mobile } from "../../design-systems/mobile";
import {
  addedPagePath,
  assignAddedPageSlug,
  buildAddedPagePath,
  findAddedPageByPath,
  hydrateAddedPageSlugs,
  publishAddedPage,
  redirectForAddedPagePath,
  renameAddedPageSlug,
  slugifyPageTitle,
  uniqueAddedPageSlug,
} from "./addedPageSlug";
import { redirectForUnavailableNavPath } from "./navDeletion";

const systems = [web, mobile];

describe("added page slug generation", () => {
  it("builds a lowercase hyphenated ASCII slug from the title", () => {
    expect(slugifyPageTitle("New page")).toBe("new-page");
    expect(slugifyPageTitle("  Filter Bar! ")).toBe("filter-bar");
    expect(slugifyPageTitle("Café Résumé")).toBe("cafe-resume");
    expect(slugifyPageTitle("***")).toBe("item");
  });

  it("uses the group path the same way built-in pages do", () => {
    expect(buildAddedPagePath("web:Getting Started", "install-notes", systems)).toBe("/getting-started/install-notes");
    expect(buildAddedPagePath("web:Foundations", "motion", systems)).toBe("/foundations/motion");
    expect(buildAddedPagePath("web:Components", "filter-bar", systems)).toBe("/components/filter-bar");
    expect(buildAddedPagePath("mobile:Components", "filter-bar", systems)).toBe("/mobile/components/filter-bar");
    expect(buildAddedPagePath("custom-sandbox:Pages", "intro", systems)).toBe("/pages/intro");
  });
});

describe("added page slug uniqueness", () => {
  it("adds a numeric suffix when the slug collides with a built-in page", () => {
    const unique = uniqueAddedPageSlug("Button", "web:Components", { systems, items: [] });
    expect(unique).toEqual({ slug: "button-2", path: "/components/button-2" });
  });

  it("adds a numeric suffix when another added page already uses the slug", () => {
    const first = assignAddedPageSlug(
      { id: "added-1", sectionKey: "web:Components", published: false },
      "Filter Bar",
      { systems, items: [] },
    );
    const second = uniqueAddedPageSlug("Filter Bar", "web:Components", { systems, items: [first] });
    expect(first.path).toBe("/components/filter-bar");
    expect(second).toEqual({ slug: "filter-bar-2", path: "/components/filter-bar-2" });
  });

  it("avoids reserved routes and existing segment prefixes", () => {
    const reserved = uniqueAddedPageSlug("Drafts", "web:Getting Started", { systems, items: [] });
    expect(reserved.path).not.toBe("/drafts");
    const segment = uniqueAddedPageSlug("Mobile", "web:Components", { systems, items: [] });
    expect(segment.path).toBe("/components/mobile");
    expect(segment.path).not.toBe("/mobile");
  });
});

describe("draft rename, publish stability, and redirects", () => {
  it("updates the slug while the page is a draft and keeps earlier URLs as aliases", () => {
    const created = assignAddedPageSlug(
      { id: "added-9", sectionKey: "web:Components", published: false },
      "New page",
      { systems, items: [] },
    );
    const renamed = renameAddedPageSlug(created, "Filter Bar", { systems, items: [created] });
    expect(created.path).toBe("/components/new-page");
    expect(renamed.path).toBe("/components/filter-bar");
    expect(renamed.aliases).toEqual(expect.arrayContaining(["/drafts/added-9", "/components/new-page"]));
    expect(redirectForAddedPagePath("/drafts/added-9", [renamed])).toBe("/components/filter-bar");
    expect(redirectForAddedPagePath("/components/new-page", [renamed])).toBe("/components/filter-bar");
    expect(redirectForAddedPagePath("/components/filter-bar", [renamed])).toBeNull();
  });

  it("keeps the slug stable after publish even if the title changes", () => {
    const draft = assignAddedPageSlug(
      { id: "added-9", sectionKey: "web:Foundations", published: false },
      "Motion",
      { systems, items: [] },
    );
    const published = publishAddedPage(draft);
    const renamed = renameAddedPageSlug(published, "Motion Tokens", { systems, items: [published] });
    expect(renamed.path).toBe("/foundations/motion");
    expect(renamed.published).toBe(true);
    expect(redirectForAddedPagePath("/drafts/added-9", [renamed])).toBe("/foundations/motion");
  });

  it("hydrates a legacy saved page onto a title slug and redirects /drafts/added-<id>", () => {
    const hydrated = hydrateAddedPageSlugs(
      [{ id: "added-171000", sectionKey: "web:Components" }],
      { "nav-label-added-added-171000": "Scratch pad" },
      systems,
    );
    expect(hydrated[0]?.published).toBe(true);
    expect(addedPagePath(hydrated[0]!)).toBe("/components/scratch-pad");
    expect(findAddedPageByPath(hydrated, "/drafts/added-171000")?.id).toBe("added-171000");
    expect(redirectForUnavailableNavPath("/drafts/added-171000", {
      hiddenNavItems: [],
      addedNavItems: hydrated,
    })).toEqual({ to: "/components/scratch-pad", replace: true });
  });
});
