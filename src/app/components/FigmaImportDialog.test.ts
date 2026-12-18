import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FigmaImportDialog } from "./FigmaImportDialog";

describe("FigmaImportDialog", () => {
  it("renders the Figma URL and JSON export choices", () => {
    const html = renderToStaticMarkup(createElement(FigmaImportDialog, { open: true, onClose: () => {} }));
    expect(html).toContain("Figma URL");
    expect(html).toContain("JSON export");
    expect(html).toContain("Import from Figma");
    expect(html).toContain('type="url"');
  });

  it("renders nothing while closed", () => {
    const html = renderToStaticMarkup(createElement(FigmaImportDialog, { open: false, onClose: () => {} }));
    expect(html).toBe("");
  });
});
