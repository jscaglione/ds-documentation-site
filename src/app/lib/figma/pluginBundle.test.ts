import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("local Figma plugin", () => {
  const manifest = JSON.parse(read("figma-plugin/manifest.json")) as {
    api: string;
    main: string;
    ui: string;
    editorType: string[];
    documentAccess: string;
    networkAccess: { allowedDomains: string[] };
  };
  const code = read("figma-plugin/code.js");
  const ui = read("figma-plugin/ui.html");

  it("loads from the manifest with no network and no build", () => {
    expect(manifest.api).toBe("1.0.0");
    expect(manifest.main).toBe("code.js");
    expect(manifest.ui).toBe("ui.html");
    expect(manifest.editorType).toEqual(["figma"]);
    expect(manifest.documentAccess).toBe("dynamic-page");
    expect(manifest.networkAccess.allowedDomains).toEqual(["none"]);
  });

  it("loads every page, keeps variants under their set, and reads styles locally", () => {
    expect(code).toContain("await figma.loadAllPagesAsync()");
    expect(code).toContain('type === "COMPONENT_SET"');
    expect(code).toContain('type === "COMPONENT"');
    expect(code).toContain("return;");
    expect(code).toContain("getLocalPaintStylesAsync()");
    expect(code).toContain("getLocalTextStylesAsync()");
    expect(code).toContain("getLocalEffectStylesAsync()");
    expect(code).toContain("schemaVersion: 1");
    expect(code).toContain("figma.fileKey || null");
    expect(code).not.toContain("api.figma.com");
    expect(code).not.toContain("fetch(");
  });

  it("offers copy, download, and rescan in the plugin window", () => {
    expect(ui).toContain("Copy JSON");
    expect(ui).toContain("Download JSON");
    expect(ui).toContain("Rescan");
    expect(ui).toContain("execCommand(\"copy\")");
    expect(ui).toContain("-figma-export.json");
    expect(ui).toContain('type: "rescan"');
  });
});
