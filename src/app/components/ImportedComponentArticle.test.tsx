import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportedComponentArticle } from "./ImportedComponentArticle";
import { canEditImportedProse } from "../lib/docComponentProse";

function html(editable: boolean, prose?: { displayName?: string; description?: string; body?: string }) {
  return renderToStaticMarkup(createElement(ImportedComponentArticle, {
    displayName: prose?.displayName ?? "Icon Button",
    description: prose?.description ?? "Press it to do the thing.",
    body: prose?.body ?? "Use it for the primary action.",
    editable,
    resetKey: 0,
    saveStatus: "idle",
    saveMessage: "",
    onCommit: () => {},
  }));
}

describe("ImportedComponentArticle preview", () => {
  it("renders the title, overview, and usage notes as read-only prose", () => {
    const markup = html(false);
    expect(markup).toContain("Icon Button");
    expect(markup).toContain("Press it to do the thing.");
    expect(markup).toContain("Use it for the primary action.");
    expect(markup).toContain("Usage");
    expect(markup).not.toContain("<textarea");
    expect(markup).not.toContain("Save text");
    expect(markup).not.toContain("contenteditable");
  });

  it("shows a plain empty state when overview and usage notes are blank", () => {
    const markup = html(false, { description: "  ", body: "" });
    expect(markup).toContain("Imported from Figma. This page has no overview yet.");
    expect(markup).toContain("No usage notes yet.");
    expect(markup).not.toContain("<textarea");
    expect(markup).not.toContain("contenteditable");
  });
});

describe("ImportedComponentArticle edit mode", () => {
  it("makes the title, overview, and usage notes editable", () => {
    const markup = html(true);
    expect(markup).not.toContain("<textarea");
    expect(markup).not.toContain("Save text");
    expect(markup.match(/contenteditable="true"/g)).toHaveLength(3);
    expect(markup).toContain('aria-label="Title"');
    expect(markup).toContain('aria-label="Overview"');
    expect(markup).toContain('aria-label="Usage notes"');
  });

  it("stays read-only when edit mode is on but the viewer cannot edit", () => {
    const markup = html(canEditImportedProse(true, false));
    expect(markup).toContain("Icon Button");
    expect(markup).not.toContain("contenteditable");
    expect(markup).not.toContain("<textarea");
    expect(markup).not.toContain("Save text");
  });
});
