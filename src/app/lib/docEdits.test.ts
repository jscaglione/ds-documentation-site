import { describe, expect, it } from "vitest";
import {
  DRAFT_BODY_FALLBACK,
  DRAFT_SECTION_TITLE_FALLBACK,
  PLACEHOLDER_BODY_FALLBACK,
  PLACEHOLDER_SECTION_TITLE,
  draftEditKeys,
  draftShowsPlaceholder,
  editingRequested,
  navLabelId,
  navSectionId,
  pageIdFromPath,
  placeholderEditKeys,
  placeholderIsStub,
  placeholderShowsBody,
  propDescriptionKey,
  sectionEditKeys,
  sectionTextDefault,
  shouldCommitOnEnter,
} from "./docEdits";

describe("editingRequested", () => {
  it("turns edit mode on only for someone who can edit", () => {
    expect(editingRequested(true, true)).toBe(true);
    expect(editingRequested(false, true)).toBe(false);
    expect(editingRequested(true, false)).toBe(false);
    expect(editingRequested(false, false)).toBe(false);
  });
});

describe("shouldCommitOnEnter", () => {
  it("commits a single-line field on Enter", () => {
    expect(shouldCommitOnEnter({ key: "Enter" }, true)).toBe(true);
  });

  it("leaves multiline fields alone so Enter inserts a line break", () => {
    expect(shouldCommitOnEnter({ key: "Enter" }, false)).toBe(false);
  });

  it("does not commit while an IME composition is confirming", () => {
    expect(shouldCommitOnEnter({ key: "Enter", isComposing: true }, true)).toBe(false);
    expect(shouldCommitOnEnter({ key: "Enter", keyCode: 229 }, true)).toBe(false);
  });
});

describe("placeholder edit keys", () => {
  it("scopes keys by the full route so systems do not collide", () => {
    const avatar = placeholderEditKeys("/components/avatar");
    const mobileButton = placeholderEditKeys("/mobile/components/button");
    const marketingHero = placeholderEditKeys("/marketing/components/hero");

    expect(avatar).toEqual({
      pageId: "page-components-avatar",
      title: "page-components-avatar-title",
      description: "page-components-avatar-description",
      bodyTitle: "page-components-avatar-body-title",
      body: "page-components-avatar-body",
    });
    expect(mobileButton.title).toBe("page-mobile-components-button-title");
    expect(marketingHero.body).toBe("page-marketing-components-hero-body");
    expect(new Set([avatar.title, mobileButton.title, marketingHero.title]).size).toBe(3);
  });

  it("ignores a query or hash and treats the site root as its own page", () => {
    expect(pageIdFromPath("/data/components/table?x=1#y")).toBe("page-data-components-table");
    expect(pageIdFromPath("/")).toBe("page-home");
  });

  it("keeps the in-progress notice until the description, heading, or body changes", () => {
    const base = {
      description: "Avatar docs.",
      descriptionFallback: "Avatar docs.",
      body: PLACEHOLDER_BODY_FALLBACK,
      sectionTitle: PLACEHOLDER_SECTION_TITLE,
    };
    expect(placeholderIsStub(base)).toBe(true);
    expect(placeholderShowsBody(base)).toBe(false);

    expect(placeholderIsStub({ ...base, description: "A round image for a person." })).toBe(false);
    expect(placeholderShowsBody({ ...base, description: "A round image for a person." })).toBe(false);

    expect(placeholderIsStub({ ...base, body: "Avatars show a photo or initials." })).toBe(false);
    expect(placeholderShowsBody({ body: "Avatars show a photo or initials.", sectionTitle: PLACEHOLDER_SECTION_TITLE })).toBe(true);

    expect(placeholderIsStub({ ...base, sectionTitle: "Usage" })).toBe(false);
    expect(placeholderIsStub({ ...base, body: "   " })).toBe(true);
  });
});

describe("draft edit keys", () => {
  it("shares the title key with the sidebar label and keeps the body on the draft", () => {
    expect(draftEditKeys("page-1")).toEqual({
      title: "nav-label-added-page-1",
      description: "draft-page-1-description",
      sectionTitle: "draft-page-1-section-title",
      body: "draft-page-1-body",
    });
    expect(draftEditKeys("page-1").title.startsWith("nav-label-added-")).toBe(true);
    expect(navLabelId("/drafts/page-1")).toBe("nav-label-/drafts/page-1");
  });

  it("shows the empty notice only while the heading and body are still the fallback", () => {
    expect(draftShowsPlaceholder({
      sectionTitle: DRAFT_SECTION_TITLE_FALLBACK,
      body: DRAFT_BODY_FALLBACK,
    })).toBe(true);
    expect(draftShowsPlaceholder({
      sectionTitle: DRAFT_SECTION_TITLE_FALLBACK,
      body: "How to use the new page.",
    })).toBe(false);
    expect(draftShowsPlaceholder({
      sectionTitle: "When to use it",
      body: DRAFT_BODY_FALLBACK,
    })).toBe(false);
  });
});

describe("section and prop keys", () => {
  it("scopes section copy to the page and still reads a unique legacy key", () => {
    const keys = sectionEditKeys("button", "variants");
    expect(keys.title).toBe("button-section-variants-title");
    expect(keys.description).toBe("button-section-variants-description");

    const read = (id: string, fallback: string) => (
      id === "section-variants-title" ? "Button variants" : fallback
    );
    expect(sectionTextDefault(read, "variants", "Variants", keys.legacyTitle)).toBe("Button variants");
  });

  it("does not reuse a legacy key that was shared across pages", () => {
    const read = () => "Edited on another page";
    expect(sectionTextDefault(read, "usage", "Usage", "section-usage-title")).toBe("Usage");
    expect(sectionTextDefault(read, "accessibility", "Accessibility", "section-accessibility-title")).toBe("Accessibility");
    expect(sectionTextDefault(read, "scale", "Spacing scale", "section-scale-title")).toBe("Spacing scale");
  });

  it("keys prop descriptions by the prop name", () => {
    expect(propDescriptionKey("button", "variant")).toBe("button-prop-variant-description");
    expect(propDescriptionKey("button", "onClick")).not.toBe(propDescriptionKey("input", "onClick"));
  });
});

describe("nav keys", () => {
  it("matches the sidebar formulas", () => {
    expect(navLabelId("/components/button")).toBe("nav-label-/components/button");
    expect(navSectionId("web", "Getting Started")).toBe("nav-section-web-getting-started");
  });
});
