import { describe, expect, it } from "vitest";
import { groupByCollection, presentColor, presentEffect, presentType, type TokenRow } from "./tokenDisplay";

function row(overrides: Partial<TokenRow> & Pick<TokenRow, "tokenType" | "value">): TokenRow {
  return {
    id: "t1",
    name: "Primary",
    collection: "Brand",
    mode: "",
    status: "published",
    syncStatus: "in_sync",
    removedInFigmaAt: null,
    ...overrides,
  };
}

describe("presentColor", () => {
  it("reads a Figma 0-1 fill and keeps a missing color from hiding the token", () => {
    const painted = presentColor(row({
      tokenType: "color",
      value: { fills: [{ type: "SOLID", color: { r: 0.169, g: 0.247, b: 0.906, a: 1 } }] },
    }));
    expect(painted.hex).toBe("#2B3FE7");
    expect(painted.copyText).toBe("#2B3FE7");
    expect(painted.css).toBe("#2B3FE7");

    const stored = presentColor(row({
      tokenType: "color",
      name: "Brand",
      value: { figmaNodeId: "1:2", description: "Imported style" },
    }));
    expect(stored.name).toBe("Brand");
    expect(stored.hex).toBeNull();
    expect(stored.copyText).toBeNull();
  });

  it("normalizes a short hex and an rgba string", () => {
    expect(presentColor(row({ tokenType: "color", value: { hex: "#abc" } })).hex).toBe("#AABBCC");
    const faded = presentColor(row({ tokenType: "color", value: { color: "rgba(43, 63, 231, 0.5)" } }));
    expect(faded.hex).toBe("#2B3FE780");
    expect(faded.css).toBe("rgba(43, 63, 231, 0.5)");
  });

  it("marks drafts and styles removed in Figma", () => {
    const view = presentColor(row({
      tokenType: "color",
      value: { hex: "#000000" },
      status: "draft",
      syncStatus: "removed",
      removedInFigmaAt: "2026-12-15T00:00:00Z",
      mode: "Dark",
    }));
    expect(view.draft).toBe(true);
    expect(view.removed).toBe(true);
    expect(view.mode).toBe("Dark");
  });
});

describe("presentType", () => {
  it("reads a Figma text style", () => {
    const view = presentType(row({
      tokenType: "typography",
      name: "Body",
      value: {
        style: {
          fontFamily: "Plus Jakarta Sans",
          fontSize: 15,
          fontWeight: 400,
          lineHeightPx: 24,
          lineHeightUnit: "PIXELS",
        },
      },
    }));
    expect(view).toMatchObject({
      fontFamily: "Plus Jakarta Sans",
      fontSize: "15px",
      fontWeight: "400",
      lineHeight: "24px",
    });
  });

  it("reads flat metrics and a percent line height", () => {
    const view = presentType(row({
      tokenType: "typography",
      name: "Display",
      value: {
        fontFamily: "Inter",
        fontSize: "2.5rem",
        fontWeight: "Bold",
        lineHeight: 1.15,
      },
    }));
    expect(view.fontSize).toBe("2.5rem");
    expect(view.fontWeight).toBe("Bold");
    expect(view.lineHeight).toBe("1.15");

    const percent = presentType(row({
      tokenType: "typography",
      name: "Title",
      value: { style: { fontSize: 32, lineHeightUnit: "FONT_SIZE_%", lineHeightPercent: 120 } },
    }));
    expect(percent.lineHeight).toBe("120%");
  });

  it("still returns the name when only the node id was stored", () => {
    const view = presentType(row({
      tokenType: "typography",
      name: "Caption",
      value: { figmaNodeId: "2:44", description: "" },
    }));
    expect(view.name).toBe("Caption");
    expect(view.fontFamily).toBeNull();
    expect(view.fontSize).toBeNull();
  });
});

describe("presentEffect", () => {
  it("builds a drop shadow and an inner shadow", () => {
    const view = presentEffect(row({
      tokenType: "effect",
      name: "Card",
      value: {
        effects: [
          { type: "DROP_SHADOW", radius: 8, offset: { x: 0, y: 2 }, color: { r: 0, g: 0, b: 0, a: 0.16 } },
          { type: "INNER_SHADOW", radius: 1, offset: { x: 0, y: 1 }, color: { r: 1, g: 1, b: 1, a: 0.4 } },
        ],
      },
    }));
    expect(view.shadow).toBe("0px 2px 8px 0px rgba(0, 0, 0, 0.16), inset 0px 1px 1px 0px rgba(255, 255, 255, 0.4)");
  });
});

describe("groupByCollection", () => {
  it("groups adjacent tokens and labels a blank collection", () => {
    const colors = [
      presentColor(row({ id: "a", tokenType: "color", collection: "Brand", name: "Primary", value: { hex: "#112233" } })),
      presentColor(row({ id: "b", tokenType: "color", collection: "Brand", name: "Secondary", value: { hex: "#445566" } })),
      presentColor(row({ id: "c", tokenType: "color", collection: "", name: "Ink", value: { hex: "#000000" } })),
    ];
    expect(groupByCollection(colors).map(group => [group.collection, group.items.map(item => item.name)])).toEqual([
      ["Brand", ["Primary", "Secondary"]],
      ["Styles", ["Ink"]],
    ]);
  });
});
