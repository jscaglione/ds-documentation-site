import { describe, expect, it } from "vitest";
import { fetchStyleNodeValues, styleValueFromNode, styleValueKey } from "./styleValue";
import { applyStyleDocument, mapStylesToTokenDrafts } from "./importPlan";
import { mergeStyles } from "./discover";

describe("styleValueFromNode", () => {
  it("stores the first visible solid fill, including alpha, and keeps the other fills", () => {
    const value = styleValueFromNode("1:2", "Brand", {
      fills: [
        { type: "SOLID", visible: false, color: { r: 1, g: 0, b: 0, a: 1 } },
        { type: "SOLID", color: { r: 0.169, g: 0.247, b: 0.906, a: 1 }, opacity: 0.5 },
        { type: "GRADIENT_LINEAR", gradientStops: [] },
      ],
    }, "color");
    expect(value.hex).toBe("#2B3FE780");
    expect(value.fillKind).toBe("mixed");
    expect(value.fills).toHaveLength(3);
    expect(value.figmaNodeId).toBe("1:2");
    expect(value.description).toBe("Brand");
  });

  it("flags a gradient or image fill instead of failing", () => {
    const gradient = styleValueFromNode("1:3", "", {
      fills: [{ type: "GRADIENT_LINEAR", visible: true }],
    }, "color");
    expect(gradient.hex).toBeUndefined();
    expect(gradient.fillKind).toBe("gradient");

    const image = styleValueFromNode("1:4", "", {
      fills: [{ type: "IMAGE", visible: true }],
    }, "color");
    expect(image.fillKind).toBe("image");
    expect(image.hex).toBeUndefined();
  });

  it("stores text metrics normalized for display", () => {
    const value = styleValueFromNode("2:42", "", {
      style: {
        fontFamily: "Plus Jakarta Sans",
        fontSize: 16,
        fontWeight: 400,
        fontStyle: "Regular",
        lineHeightPx: 24,
        lineHeightUnit: "PIXELS",
        letterSpacing: 0.5,
        textCase: "UPPER",
      },
    }, "typography");
    expect(value).toMatchObject({
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 400,
      fontStyle: "Regular",
      lineHeight: "24px",
      letterSpacing: "0.5px",
      textCase: "UPPER",
    });

    const percent = styleValueFromNode("2:40", "", {
      style: { fontFamily: "Inter", fontSize: 32, lineHeightUnit: "FONT_SIZE_%", lineHeightPercent: 120 },
    }, "typography");
    expect(percent.lineHeight).toBe("120%");
  });

  it("stores visible effects", () => {
    const value = styleValueFromNode("3:1", "Card", {
      effects: [
        { type: "DROP_SHADOW", visible: false, radius: 1 },
        { type: "DROP_SHADOW", radius: 8, offset: { x: 0, y: 2 }, color: { r: 0, g: 0, b: 0, a: 0.16 } },
      ],
    }, "effect");
    expect(value.effects).toEqual([
      { type: "DROP_SHADOW", radius: 8, offset: { x: 0, y: 2 }, color: { r: 0, g: 0, b: 0, a: 0.16 } },
    ]);
  });
});

describe("applyStyleDocument", () => {
  it("fills a draft that only had a node id", () => {
    const [draft] = mapStylesToTokenDrafts([
      { nodeId: "2:42", name: "Body", description: "", tokenType: "typography" },
    ]);
    expect(styleValueKey(draft.value)).toBe("{}");
    const filled = applyStyleDocument(draft, {
      style: { fontFamily: "Inter", fontSize: 15, fontWeight: 400, lineHeightPx: 24, lineHeightUnit: "PIXELS" },
    });
    expect(filled.value).toMatchObject({ fontFamily: "Inter", fontSize: 15, lineHeight: "24px" });
    expect(styleValueKey(draft.value)).not.toBe(styleValueKey(filled.value));
  });
});

describe("mergeStyles", () => {
  it("keeps a published style and adds a local one with a new node id", () => {
    const merged = mergeStyles(
      [{ nodeId: "2:1", name: "Primary", description: "Published", tokenType: "color" }],
      [
        { nodeId: "2:1", name: "Primary", description: "Local copy", tokenType: "color" },
        { nodeId: "2:8", name: "Ink", description: "", tokenType: "color" },
      ],
    );
    expect(merged).toEqual([
      { nodeId: "2:8", name: "Ink", description: "", tokenType: "color" },
      { nodeId: "2:1", name: "Primary", description: "Published", tokenType: "color" },
    ]);
  });
});

describe("fetchStyleNodeValues", () => {
  it("batches style nodes and leaves the unfetched ids off the missing list on 429", async () => {
    const calls: string[] = [];
    const specs = Array.from({ length: 21 }, (_, index) => ({
      nodeId: `2:${index + 1}`,
      description: "",
      tokenType: index === 0 ? "color" : "typography",
    }));
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (calls.length === 1) {
        const nodes: Record<string, unknown> = {};
        for (let index = 1; index <= 20; index += 1) {
          nodes[`2:${index}`] = {
            document: index === 1
              ? { fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }] }
              : { style: { fontFamily: "Inter", fontSize: 12, fontWeight: 400, lineHeightPx: 16, lineHeightUnit: "PIXELS" } },
          };
        }
        return new Response(JSON.stringify({ nodes }), { status: 200 });
      }
      return new Response("slow", { status: 429, headers: { "Retry-After": "6" } });
    };

    const result = await fetchStyleNodeValues("FileKey123", specs, "token", fetchImpl);
    expect(calls).toHaveLength(2);
    expect(calls[0].split(",")).toHaveLength(20);
    expect(result.values).toHaveLength(20);
    expect(result.values[0]).toMatchObject({ figmaNodeId: "2:1", hex: "#000000", fillKind: "solid" });
    expect(result.missingNodeIds).toEqual([]);
    expect(result.rateLimited).toEqual({ retryAfter: "6", remainingNodeIds: ["2:21"] });
  });
});
