import { describe, expect, it } from "vitest";
import { discoverFigmaFile, FigmaRequestError, previewFigmaNodes } from "./discover";

const FILE = "Abcdefghijklmnop123456";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function routes(map: Record<string, Response | (() => Response)>): typeof fetch {
  return async input => {
    const url = String(input);
    const key = Object.keys(map).find(part => url.includes(part));
    if (!key) return jsonResponse({ error: `unexpected ${url}` }, 500);
    const found = map[key];
    return typeof found === "function" ? found() : found;
  };
}

describe("discoverFigmaFile", () => {
  it("merges local file styles into the published library with one shallow read", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/components")) {
        return jsonResponse({
          meta: {
            components: [
              { node_id: "1:2", name: "Icon", description: "A glyph" },
              { node_id: "1:9", name: "Size=Small", description: "variant" },
            ],
          },
        });
      }
      if (url.endsWith("/component_sets")) {
        return jsonResponse({
          meta: {
            component_sets: [
              { node_id: "1:1", name: "Button", description: "Actions" },
            ],
          },
        });
      }
      if (url.endsWith("/styles")) {
        return jsonResponse({
          meta: {
            styles: [
              { node_id: "2:1", name: "Color/Primary", description: "Brand", style_type: "FILL" },
              { node_id: "2:2", name: "Body", description: "", style_type: "TEXT" },
              { node_id: "2:3", name: "Shadow", description: "", style_type: "EFFECT" },
              { node_id: "2:4", name: "Layout", description: "", style_type: "GRID" },
            ],
          },
        });
      }
      if (url.includes("depth=1")) {
        return jsonResponse({
          styles: {
            "2:1": { name: "Color/Primary", styleType: "FILL", description: "Brand" },
            "2:8": { name: "Local/Ink", styleType: "FILL", description: "Not published" },
          },
        });
      }
      return jsonResponse({ unexpected: true }, 500);
    };

    const result = await discoverFigmaFile(FILE, "token", fetchImpl);
    expect(calls).toHaveLength(4);
    expect(calls.some(url => url.includes("depth=1"))).toBe(true);
    expect(calls.some(url => url.includes("depth=2"))).toBe(false);
    expect(result.source).toBe("library");
    expect(result.components).toEqual([
      { nodeId: "1:1", name: "Button", description: "Actions", kind: "component_set" },
      { nodeId: "1:2", name: "Icon", description: "A glyph", kind: "component" },
    ]);
    expect(result.styles.map(style => [style.name, style.tokenType])).toEqual([
      ["Body", "typography"],
      ["Color/Primary", "color"],
      ["Local/Ink", "color"],
      ["Shadow", "effect"],
    ]);
  });

  it("falls back to a shallow file read when the published library is empty", async () => {
    const calls: string[] = [];
    const fetchImpl = routes({
      "/components": jsonResponse({ meta: { components: [] } }),
      "/component_sets": jsonResponse({ meta: { component_sets: [] } }),
      "/styles": jsonResponse({ meta: { styles: [] } }),
      "depth=2": () => {
        calls.push("file");
        return jsonResponse({
          components: {},
          componentSets: {},
          styles: {
            "4:1": { name: "Space/4", styleType: "FILL", description: "Not spacing, a fill" },
          },
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "0:1",
                type: "CANVAS",
                children: [
                  { id: "3:1", type: "COMPONENT_SET", name: "Card", description: "Surface" },
                  { id: "3:2", type: "COMPONENT", name: "Badge", description: "" },
                  { id: "3:3", type: "FRAME", name: "Ignore" },
                ],
              },
            ],
          },
        });
      },
    });
    const wrapped: typeof fetch = async (input, init) => {
      calls.push(String(input));
      return fetchImpl(input, init);
    };

    const result = await discoverFigmaFile(FILE, "token", wrapped);
    expect(calls.some(url => url.includes("depth=2"))).toBe(true);
    expect(result.source).toBe("file");
    expect(result.components).toEqual([
      { nodeId: "3:2", name: "Badge", description: "", kind: "component" },
      { nodeId: "3:1", name: "Card", description: "Surface", kind: "component_set" },
    ]);
    expect(result.styles).toEqual([
      { nodeId: "4:1", name: "Space/4", description: "Not spacing, a fill", tokenType: "color" },
    ]);
  });

  it("uses file component maps and skips variant children of a set", async () => {
    const fetchImpl = routes({
      "/components": jsonResponse({ meta: { components: [] } }),
      "/component_sets": jsonResponse({ meta: { component_sets: [] } }),
      "/styles": jsonResponse({ meta: { styles: [{ node_id: "9:1", name: "Type", style_type: "TEXT" }] } }),
      "depth=2": jsonResponse({
        componentSets: {
          "5:1": { name: "Button", description: "Set" },
        },
        components: {
          "5:2": { name: "Size=Small", description: "", componentSetId: "5:1" },
          "5:3": { name: "Icon", description: "Standalone" },
        },
        styles: {},
        document: { id: "0:0", type: "DOCUMENT", children: [] },
      }),
    });

    const result = await discoverFigmaFile(FILE, "token", fetchImpl);
    expect(result.components.map(item => item.name)).toEqual(["Button", "Icon"]);
    expect(result.styles).toHaveLength(1);
    expect(result.source).toBe("file");
  });

  it("stops on 429 and does not call the rest of the library", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/components")) return jsonResponse({ meta: { components: [] } });
      return new Response("rate", { status: 429, headers: { "Retry-After": "12" } });
    };

    await expect(discoverFigmaFile(FILE, "token", fetchImpl)).rejects.toMatchObject({
      name: "FigmaRequestError",
      status: 429,
      retryAfter: "12",
      message: "Figma rate limit reached. Retry after 12.",
    });
    expect(calls).toHaveLength(2);
    await expect(discoverFigmaFile(FILE, "token", fetchImpl)).rejects.toBeInstanceOf(FigmaRequestError);
  });

  it("passes a 403 through with a clear message and does not retry", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("no", { status: 403 });
    };
    await expect(discoverFigmaFile(FILE, "token", fetchImpl)).rejects.toMatchObject({
      status: 403,
      message: expect.stringMatching(/denied access \(403\)/),
    });
    expect(calls).toBe(1);
  });
});

describe("previewFigmaNodes", () => {
  it("batches node ids and numbers duplicates against existing names", async () => {
    const calls: string[] = [];
    const ids = Array.from({ length: 21 }, (_, i) => `1:${i + 1}`);
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      const query = new URL(url).searchParams.get("ids") ?? "";
      const batch = query.split(",").map(id => decodeURIComponent(id));
      const nodes: Record<string, unknown> = {};
      for (const id of batch) {
        const index = Number(id.split(":")[1]);
        nodes[id] = {
          document: {
            id,
            name: index <= 2 ? "Button" : `Icon ${index}`,
            description: index === 1 ? "Press me" : "",
            type: "COMPONENT",
            absoluteBoundingBox: { width: 120.4, height: 40 },
            componentPropertyDefinitions: index === 1
              ? {
                  "Size#12": { type: "VARIANT", defaultValue: "Medium", variantOptions: ["Small", "Medium"] },
                  "Label#4": { type: "TEXT", defaultValue: "OK" },
                }
              : {},
          },
        };
      }
      return jsonResponse({ nodes });
    };

    const items = await previewFigmaNodes(FILE, ids, {
      displayNames: ["Button"],
      slugs: ["button"],
    }, "token", fetchImpl);

    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("/nodes?ids=");
    expect(calls[0].split(",")).toHaveLength(20);
    expect(items).toHaveLength(21);
    expect(items[0]).toMatchObject({
      nodeId: "1:1",
      name: "Button",
      description: "Press me",
      width: 120,
      height: 40,
      renamed: true,
      displayName: "Button 2",
      slug: "button-2",
      status: "draft",
      variantProps: [
        { name: "Size", type: "VARIANT", defaultValue: "Medium", options: ["Small", "Medium"] },
        { name: "Label", type: "TEXT", defaultValue: "OK" },
      ],
    });
    expect(items[1]).toMatchObject({
      name: "Button",
      renamed: true,
      displayName: "Button 3",
      slug: "button-3",
    });
    expect(items[2]).toMatchObject({
      name: "Icon 3",
      renamed: false,
      displayName: "Icon 3",
      slug: "icon-3",
      status: "draft",
    });
  });

  it("does not call Figma when nothing is selected", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return jsonResponse({});
    };
    await expect(previewFigmaNodes(FILE, ["  ", ""], {}, "token", fetchImpl)).resolves.toEqual([]);
    expect(calls).toBe(0);
  });

  it("stops the next batch when Figma returns 429", async () => {
    let calls = 0;
    const ids = Array.from({ length: 21 }, (_, i) => `8:${i}`);
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("", { status: 429, headers: { "Retry-After": "3" } });
    };
    await expect(previewFigmaNodes(FILE, ids, {}, "token", fetchImpl)).rejects.toMatchObject({
      status: 429,
      retryAfter: "3",
    });
    expect(calls).toBe(1);
  });
});
