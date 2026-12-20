import { describe, expect, it } from "vitest";
import { styleValueSummary } from "./styleValue";
import {
  listPluginExport,
  parsePluginExport,
  parsePluginExportText,
  planPluginImport,
  sourceUrlForFileKey,
  type PluginExportResult,
  type PluginExportV1,
} from "./pluginExport";

function exportErrors(result: PluginExportResult): string[] {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("expected the plugin export to be rejected");
  return result.errors;
}

const EXPORTED_AT = "2026-12-17T15:04:00.000Z";

function component(overrides: Record<string, unknown> = {}) {
  return {
    nodeId: "12:1",
    name: "Button",
    kind: "component_set",
    description: "Primary action",
    pageName: "Components",
    variants: [
      { nodeId: "12:2", name: "Size=Small", properties: { Size: "Small" } },
      { nodeId: "12:3", name: "Size=Medium", properties: { Size: "Medium" } },
    ],
    componentProperties: {
      Label: { type: "TEXT", defaultValue: "Button" },
      "Size#12:9": {
        type: "VARIANT",
        defaultValue: "Medium",
        variantOptions: ["Small", "Medium"],
      },
    },
    variantGroupProperties: {
      Size: { values: ["Small", "Medium"] },
    },
    ...overrides,
  };
}

function style(overrides: Record<string, unknown> = {}) {
  return {
    nodeId: "S:paint",
    styleId: "paint-key",
    name: "Color/Primary",
    styleType: "FILL",
    description: "Brand",
    value: {
      paints: [
        { type: "SOLID", visible: false, opacity: 1, color: { r: 1, g: 0, b: 0 } },
        { type: "SOLID", visible: true, opacity: 0.5, color: { r: 0.169, g: 0.247, b: 0.906 }, hex: "#2B3FE780", rgba: "rgba(43, 63, 231, 0.5)" },
        { type: "GRADIENT_LINEAR", visible: true },
      ],
    },
    ...overrides,
  };
}

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    fileName: "Design System",
    fileKey: "Abcdefghijklmnop123456",
    exportedAt: EXPORTED_AT,
    components: [component()],
    styles: [
      style(),
      style({
        nodeId: "S:type",
        styleId: "type-key",
        name: "Body",
        styleType: "TEXT",
        description: "",
        value: {
          fontFamily: "Inter",
          fontStyle: "Regular",
          fontSize: 32,
          lineHeight: { unit: "PERCENT", value: 120 },
          letterSpacing: { unit: "PIXELS", value: 0.5 },
          textCase: "UPPER",
        },
      }),
      style({
        nodeId: "S:effect",
        styleId: "effect-key",
        name: "Shadow/Soft",
        styleType: "EFFECT",
        description: "Card",
        value: {
          effects: [
            { type: "DROP_SHADOW", visible: false, radius: 1 },
            {
              type: "DROP_SHADOW",
              visible: true,
              radius: 8,
              spread: null,
              offset: { x: 0, y: 2 },
              color: { r: 0, g: 0, b: 0, a: 0.16 },
            },
          ],
        },
      }),
    ],
    ...overrides,
  };
}

function parsed(overrides: Record<string, unknown> = {}): PluginExportV1 {
  const result = parsePluginExport(payload(overrides));
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.value;
}

describe("parsePluginExport", () => {
  it("accepts a plugin export and lists sets, variants, and styles", () => {
    const result = parsePluginExport(payload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe(1);
    expect(result.value.fileKey).toBe("Abcdefghijklmnop123456");
    expect(result.value.components[0].variants).toHaveLength(2);
    expect(result.value.components[0].componentProperties["Size#12:9"].variantOptions).toEqual(["Small", "Medium"]);

    const listed = listPluginExport(result.value);
    expect(listed.components[0]).toMatchObject({
      name: "Button",
      kind: "component_set",
      pageName: "Components",
      variantCount: 2,
    });
    expect(listed.styles.map(item => item.tokenType)).toEqual(["color", "typography", "effect"]);
  });

  it("accepts an empty component list and an empty style list", () => {
    const result = parsePluginExport(payload({ components: [], styles: [], fileKey: null, fileName: "" }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.components).toEqual([]);
    expect(result.value.styles).toEqual([]);
    expect(result.value.fileKey).toBeNull();
  });

  it("accepts lowercase style types and a simplified color value", () => {
    const result = parsePluginExport(payload({
      components: [],
      styles: [style({ styleType: "fill", value: { hex: "#abc" } })],
    }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.styles[0].styleType).toBe("FILL");
  });

  it("rejects malformed JSON, the wrong shape, and an empty paste", () => {
    expect(exportErrors(parsePluginExportText(""))).toEqual(["Paste a JSON export or choose a .json file."]);
    expect(exportErrors(parsePluginExportText("{"))[0]).toMatch(/not valid JSON/);
    expect(exportErrors(parsePluginExportText("[]"))[0]).toMatch(/JSON object/);
    expect(exportErrors(parsePluginExport(null))[0]).toMatch(/JSON object/);
  });

  it("rejects a missing or unsupported schema version", () => {
    const missing = payload();
    delete missing.schemaVersion;
    expect(exportErrors(parsePluginExport(missing))[0]).toMatch(/missing schemaVersion/);

    expect(parsePluginExport(payload({ schemaVersion: 2 })).ok).toBe(false);
    const wrong = parsePluginExport(payload({ schemaVersion: 2 }));
    if (wrong.ok) return;
    expect(wrong.errors[0]).toMatch(/schema version 2/);
    expect(wrong.errors[0]).toMatch(/version 1/);

    const textVersion = parsePluginExport(payload({ schemaVersion: "1" }));
    expect(textVersion.ok).toBe(false);
  });

  it("names missing fields and invalid items", () => {
    const result = parsePluginExport(payload({
      fileKey: "",
      exportedAt: "yesterday",
      components: [
        component({ name: "  ", nodeId: "" }),
        component({ nodeId: "12:8", name: "Icon", kind: "widget" }),
        "nope",
      ],
      styles: [
        style({ name: "Layout", styleType: "GRID", value: null }),
        style({ nodeId: "S:dup", name: "Ink", value: { paints: ["red"] } }),
      ],
    }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join("\n")).toMatch(/fileKey is empty/);
    expect(result.errors.join("\n")).toMatch(/exportedAt/);
    expect(result.errors.join("\n")).toMatch(/Component 1 is missing a name/);
    expect(result.errors.join("\n")).toMatch(/kind "widget"/);
    expect(result.errors.join("\n")).toMatch(/Component 3 must be an object/);
    expect(result.errors.join("\n")).toMatch(/style type "GRID"/);
    expect(result.errors.join("\n")).toMatch(/paints/);
  });

  it("rejects a duplicate node id and a variant without a name", () => {
    const duplicate = parsePluginExport(payload({
      styles: [],
      components: [
        component({ kind: "component", variants: [] }),
        component({ nodeId: "12:1", name: "Button copy", kind: "component", variants: [] }),
      ],
    }));
    expect(duplicate.ok).toBe(false);
    if (duplicate.ok) return;
    expect(duplicate.errors.join("\n")).toMatch(/already used by another component/);

    const variant = parsePluginExport(payload({
      styles: [],
      components: [component({ variants: [{ nodeId: "12:2" }] })],
    }));
    expect(variant.ok).toBe(false);
    if (variant.ok) return;
    expect(variant.errors.join("\n")).toMatch(/variant 1 needs a node id and a name/);
  });

  it("rejects components or styles that are not lists", () => {
    const result = parsePluginExport(payload({ components: {}, styles: "none" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join("\n")).toMatch(/components must be a list/);
    expect(result.errors.join("\n")).toMatch(/styles must be a list/);
  });
});

describe("planPluginImport", () => {
  it("keeps variant properties and numbers a slug that is already used", () => {
    const plan = planPluginImport(parsed({ styles: [] }), {
      componentNodeIds: ["12:1"],
      styleNodeIds: [],
    }, {
      taken: { displayNames: ["Button"], slugs: ["button"] },
      existingNodeIds: [],
      existingTokenKeys: [],
    });

    expect(plan.components).toHaveLength(1);
    const row = plan.components[0];
    expect(row.displayName).toBe("Button 2");
    expect(row.slug).toBe("button-2");
    expect(row.renamed).toBe(true);
    expect(row.row).toMatchObject({
      slug: "button-2",
      name: "Button",
      display_name: "Button 2",
      status: "draft",
      figma_node_id: "12:1",
      content: { description: "Primary action", body: "" },
      sync_status: "in_sync",
    });
    expect(row.row.props).toEqual([
      { name: "Label", type: "TEXT", defaultValue: "Button" },
      { name: "Size", type: "VARIANT", defaultValue: "Medium", options: ["Small", "Medium"] },
    ]);
    expect(row.row.variants).toEqual([
      { nodeId: "12:2", name: "Size=Small", properties: { Size: "Small" } },
      { nodeId: "12:3", name: "Size=Medium", properties: { Size: "Medium" } },
    ]);
    expect(row.row.figma_snapshot.variantProps).toEqual(row.row.props);
    expect(row.preview.variantProps.map(prop => prop.name)).toEqual(["Label", "Size"]);
    expect(plan.sourceUrl).toBe("https://www.figma.com/design/Abcdefghijklmnop123456");
    expect(plan.sourceUrl).toMatch(/^https?:\/\/(?:www\.)?figma\.com\//);
  });

  it("builds variant props from variant groups when definitions are empty", () => {
    const plan = planPluginImport(parsed({
      styles: [],
      components: [component({
        kind: "component_set",
        componentProperties: {},
        variantGroupProperties: { Tone: { values: ["Neutral", "Danger"] } },
      })],
    }), {
      componentNodeIds: ["12:1"],
      styleNodeIds: [],
    });
    expect(plan.components[0].row.props).toEqual([
      { name: "Tone", type: "VARIANT", defaultValue: "Neutral", options: ["Neutral", "Danger"] },
    ]);
  });

  it("skips a component that was already imported and does not spend its slug", () => {
    const plan = planPluginImport(parsed({
      styles: [],
      components: [
        component(),
        component({ nodeId: "12:9", name: "Button", kind: "component", variants: [], componentProperties: {}, variantGroupProperties: {} }),
      ],
    }), {
      componentNodeIds: ["12:1", "12:9"],
      styleNodeIds: [],
    }, {
      taken: {},
      existingNodeIds: ["12:1"],
      existingTokenKeys: [],
    });
    expect(plan.components.map(item => item.nodeId)).toEqual(["12:9"]);
    expect(plan.components[0].slug).toBe("button");
    expect(plan.skipped).toEqual([
      {
        nodeId: "12:1",
        name: "Button",
        reason: "Already imported. The page was left as it is.",
        kind: "component",
      },
    ]);
  });

  it("maps color, type, and effect values and splits style names", () => {
    const plan = planPluginImport(parsed({ components: [] }), {
      componentNodeIds: [],
      styleNodeIds: ["S:paint", "S:type", "S:effect"],
    });
    expect(plan.tokens.map(token => ({
      collection: token.collection,
      name: token.name,
      tokenType: token.tokenType,
    }))).toEqual([
      { collection: "Color", name: "Primary", tokenType: "color" },
      { collection: "", name: "Body", tokenType: "typography" },
      { collection: "Shadow", name: "Soft", tokenType: "effect" },
    ]);

    const [color, type, effect] = plan.tokens.map(token => token.row.value);
    expect(color.hex).toBe("#2B3FE780");
    expect(color.fillKind).toBe("mixed");
    expect(color.figmaNodeId).toBe("S:paint");
    expect(color.description).toBe("Brand");
    expect(type).toMatchObject({
      fontFamily: "Inter",
      fontStyle: "Regular",
      fontSize: 32,
      fontWeight: 400,
      lineHeight: "120%",
      letterSpacing: "0.5px",
      textCase: "UPPER",
    });
    expect(effect.effects).toEqual([
      { type: "DROP_SHADOW", radius: 8, offset: { x: 0, y: 2 }, color: { r: 0, g: 0, b: 0, a: 0.16 } },
    ]);
    expect(styleValueSummary(color)).toBe("#2B3FE780");
    expect(plan.tokens[0].row).toMatchObject({
      mode: "",
      status: "draft",
      sync_status: "in_sync",
      figma_snapshot: { description: "Brand", tokenType: "color" },
    });
  });

  it("reads a flat hex or rgba when the export has no paint list", () => {
    const hex = planPluginImport(parsed({
      components: [],
      styles: [style({ value: { hex: "#0af" } })],
    }), { componentNodeIds: [], styleNodeIds: ["S:paint"] });
    expect(hex.tokens[0].row.value.hex).toBe("#00AAFF");
    expect(hex.tokens[0].row.value.fillKind).toBe("solid");

    const rgba = planPluginImport(parsed({
      components: [],
      styles: [style({ value: { rgba: "rgba(10, 20, 30, 0.5)" } })],
    }), { componentNodeIds: [], styleNodeIds: ["S:paint"] });
    expect(rgba.tokens[0].row.value.hex).toBe("#0A141E80");
  });

  it("skips a token that already exists for the file and a repeated name in the export", () => {
    const plan = planPluginImport(parsed({
      components: [],
      styles: [
        style(),
        style({ nodeId: "S:again", styleId: "again", name: "Color/Primary" }),
        style({ nodeId: "S:ink", styleId: "ink", name: "Color/Ink", value: { hex: "#111111" } }),
      ],
    }), {
      componentNodeIds: [],
      styleNodeIds: ["S:paint", "S:again", "S:ink"],
    }, {
      taken: {},
      existingNodeIds: [],
      existingTokenKeys: ["Color\0Ink\0"],
    });
    expect(plan.tokens.map(token => token.nodeId)).toEqual(["S:paint"]);
    expect(plan.skipped.map(item => item.reason)).toEqual([
      "A token with this name is already in this export.",
      "A token with this name already exists for this file.",
    ]);
  });

  it("imports only the selected rows and leaves an empty selection empty", () => {
    const selected = planPluginImport(parsed(), {
      componentNodeIds: [],
      styleNodeIds: ["S:type"],
    });
    expect(selected.components).toEqual([]);
    expect(selected.tokens.map(token => token.name)).toEqual(["Body"]);

    const empty = planPluginImport(parsed({ components: [], styles: [] }), {
      componentNodeIds: [],
      styleNodeIds: [],
    });
    expect(empty.components).toEqual([]);
    expect(empty.tokens).toEqual([]);
    expect(empty.skipped).toEqual([]);
  });

  it("does not invent a Figma source URL when the file key is null", () => {
    expect(sourceUrlForFileKey(null)).toBeNull();
    const plan = planPluginImport(parsed({ fileKey: null, fileName: "Untitled" }), {
      componentNodeIds: ["12:1"],
      styleNodeIds: [],
    });
    expect(plan.fileKey).toBeNull();
    expect(plan.sourceUrl).toBeNull();
    expect(plan.fileName).toBe("Untitled");
  });

  it("slugifies a nested component name and keeps later copies numbered", () => {
    const plan = planPluginImport(parsed({
      styles: [],
      components: [
        component({ nodeId: "4:1", name: "Icons / Menu", kind: "component", variants: [], componentProperties: {}, variantGroupProperties: {} }),
        component({ nodeId: "4:2", name: "Icons / Menu", kind: "component", variants: [], componentProperties: {}, variantGroupProperties: {} }),
      ],
    }), {
      componentNodeIds: ["4:1", "4:2"],
      styleNodeIds: [],
    });
    expect(plan.components.map(item => item.slug)).toEqual(["icons-menu", "icons-menu-2"]);
    expect(plan.components.map(item => item.renamed)).toEqual([false, true]);
  });
});
