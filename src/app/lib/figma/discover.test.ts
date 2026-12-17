import { describe, expect, it } from "vitest";
import { discoverFigmaFile, FigmaRequestError, previewFigmaNodes } from "./discover";

const FILE = "Abcdefghijklmnop123456";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function nodeIds(url: string): string[] {
  const ids = new URL(url).searchParams.get("ids") ?? "";
  return ids.split(",").filter(Boolean).map(id => decodeURIComponent(id));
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
  it("merges local file styles into the published library with one whole-file read", async () => {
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
      if (url.includes("depth=2")) {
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
    expect(calls.some(url => url === `https://api.figma.com/v1/files/${FILE}?depth=2`)).toBe(true);
    expect(calls.some(url => /[?&]ids=/.test(url))).toBe(false);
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

  it("reads components from the file when nothing is published", async () => {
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
                  { id: "3:3", type: "FRAME", name: "Ignore", children: [] },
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

  it("finds unpublished components and component sets nested in frames, sections, and groups", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/components") || url.endsWith("/component_sets") || url.endsWith("/styles")) {
        const key = url.endsWith("/component_sets") ? "component_sets" : url.endsWith("/styles") ? "styles" : "components";
        return jsonResponse({ meta: { [key]: [] } });
      }
      if (url.includes("?depth=2")) {
        return jsonResponse({
          components: {
            "3:2": { name: "Badge", description: "From map" },
            "99:1": { name: "Remote Icon", description: "Other file", remote: true },
          },
          componentSets: {},
          styles: {},
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "0:1",
                type: "CANVAS",
                name: "Components",
                children: [
                  { id: "3:1", type: "COMPONENT", name: "Avatar", description: "" },
                  { id: "4:1", type: "SECTION", name: "Library" },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/nodes?")) {
        expect(url).toContain("depth=1");
        expect(url).not.toContain("geometry=");
        const ids = nodeIds(url);
        if (ids.length === 1 && ids[0] === "4:1") {
          return jsonResponse({
            nodes: {
              "4:1": {
                document: {
                  id: "4:1",
                  type: "SECTION",
                  name: "Library",
                  children: [
                    { id: "5:1", type: "FRAME", name: "Controls" },
                    { id: "5:2", type: "FRAME", name: "Status" },
                  ],
                },
              },
            },
          });
        }
        if (ids.includes("5:1") && ids.includes("5:2")) {
          return jsonResponse({
            nodes: {
              "5:1": {
                document: {
                  id: "5:1",
                  type: "FRAME",
                  name: "Controls",
                  children: [
                    { id: "6:1", type: "GROUP", name: "Inner" },
                  ],
                },
              },
              "5:2": {
                document: {
                  id: "5:2",
                  type: "FRAME",
                  name: "Status",
                  children: [
                    { id: "7:4", type: "COMPONENT", name: "Pin", description: "Mark" },
                  ],
                },
              },
            },
          });
        }
        if (ids.length === 1 && ids[0] === "6:1") {
          return jsonResponse({
            nodes: {
              "6:1": {
                document: {
                  id: "6:1",
                  type: "GROUP",
                  name: "Inner",
                  children: [
                    {
                      id: "7:1",
                      type: "COMPONENT_SET",
                      name: "Card",
                      description: "Surface",
                      children: [
                        { id: "7:2", type: "COMPONENT", name: "State=Active", componentSetId: "7:1" },
                        { id: "7:3", type: "COMPONENT", name: "State=Idle", componentSetId: "7:1" },
                      ],
                    },
                  ],
                },
              },
            },
          });
        }
        return jsonResponse({ unexpected: ids }, 500);
      }
      return jsonResponse({ unexpected: url }, 500);
    };

    const result = await discoverFigmaFile(FILE, "token", fetchImpl);
    const nodeCalls = calls.filter(url => url.includes("/nodes?"));
    expect(nodeCalls).toHaveLength(3);
    expect(nodeIds(nodeCalls[0])).toEqual(["4:1"]);
    expect(nodeIds(nodeCalls[1]).sort()).toEqual(["5:1", "5:2"]);
    expect(nodeIds(nodeCalls[2])).toEqual(["6:1"]);
    expect(nodeCalls.join(" ")).not.toContain("7%3A");
    expect(result.source).toBe("file");
    expect(result.components).toEqual([
      { nodeId: "3:1", name: "Avatar", description: "", kind: "component" },
      { nodeId: "3:2", name: "Badge", description: "From map", kind: "component" },
      { nodeId: "7:1", name: "Card", description: "Surface", kind: "component_set" },
      { nodeId: "7:4", name: "Pin", description: "Mark", kind: "component" },
    ]);
  });

  it("merges published and local components, dedupes them, and hides variants of a present set", async () => {
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      if (url.endsWith("/components")) {
        return jsonResponse({
          meta: {
            components: [
              { node_id: "1:2", name: "Icon", description: "A glyph" },
              { node_id: "1:9", name: "Size=Small", description: "variant" },
              { node_id: "8:2", name: "State=Active", description: "variant", component_set_id: "8:1" },
              { node_id: "6:6", name: "Legacy", description: "Set was not published", component_set_id: "404:1" },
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
          meta: { styles: [{ node_id: "2:1", name: "Color/Primary", style_type: "FILL" }] },
        });
      }
      if (url.includes("?depth=2")) {
        expect(url).toBe(`https://api.figma.com/v1/files/${FILE}?depth=2`);
        return jsonResponse({
          components: {
            "1:2": { name: "Icon", description: "Local glyph" },
            "99:9": { name: "Remote Icon", description: "", remote: true },
          },
          componentSets: {
            "1:1": { name: "Button", description: "Local actions" },
          },
          styles: {
            "2:1": { name: "Color/Primary", styleType: "FILL", description: "Brand" },
            "2:8": { name: "Local/Ink", styleType: "FILL", description: "Not published" },
          },
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "0:1",
                type: "CANVAS",
                name: "Page",
                children: [
                  { id: "1:2", type: "COMPONENT", name: "Icon", description: "Local glyph" },
                  { id: "1:1", type: "COMPONENT_SET", name: "Button", description: "Local actions" },
                  { id: "4:1", type: "SECTION", name: "Nested" },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/nodes?")) {
        const ids = nodeIds(url);
        if (ids.length === 1 && ids[0] === "4:1") {
          return jsonResponse({
            nodes: {
              "4:1": {
                document: {
                  id: "4:1",
                  type: "SECTION",
                  name: "Nested",
                  children: [
                    { id: "5:1", type: "FRAME", name: "More" },
                  ],
                },
              },
            },
          });
        }
        if (ids.length === 1 && ids[0] === "5:1") {
          return jsonResponse({
            nodes: {
              "5:1": {
                document: {
                  id: "5:1",
                  type: "FRAME",
                  name: "More",
                  children: [
                    { id: "8:4", type: "COMPONENT", name: "Chip", description: "Small" },
                    {
                      id: "8:1",
                      type: "COMPONENT_SET",
                      name: "Tabs",
                      description: "Switch",
                      children: [
                        { id: "8:2", type: "COMPONENT", name: "State=Active", description: "variant", componentSetId: "8:1" },
                        { id: "8:3", type: "COMPONENT", name: "State=Idle", description: "", componentSetId: "8:1" },
                      ],
                    },
                  ],
                },
              },
            },
          });
        }
        return jsonResponse({ unexpected: ids }, 500);
      }
      return jsonResponse({ unexpected: url }, 500);
    };

    const result = await discoverFigmaFile(FILE, "token", fetchImpl);
    expect(result.source).toBe("library");
    expect(result.components).toEqual([
      { nodeId: "1:1", name: "Button", description: "Actions", kind: "component_set" },
      { nodeId: "8:4", name: "Chip", description: "Small", kind: "component" },
      { nodeId: "1:2", name: "Icon", description: "A glyph", kind: "component" },
      { nodeId: "6:6", name: "Legacy", description: "Set was not published", kind: "component" },
      { nodeId: "8:1", name: "Tabs", description: "Switch", kind: "component_set" },
    ]);
    expect(result.styles.map(style => style.name)).toEqual(["Color/Primary", "Local/Ink"]);
  });

  it("keeps discovery on the whole file when a pasted node id is supplied", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/components") || url.endsWith("/component_sets") || url.endsWith("/styles")) {
        const key = url.endsWith("/component_sets") ? "component_sets" : url.endsWith("/styles") ? "styles" : "components";
        return jsonResponse({ meta: { [key]: [] } });
      }
      if (url.includes("?depth=2")) {
        return jsonResponse({
          document: { id: "0:0", type: "DOCUMENT", children: [] },
          components: {},
          componentSets: {},
          styles: {},
        });
      }
      return jsonResponse({ unexpected: url }, 500);
    };

    const result = await discoverFigmaFile(FILE, "token", fetchImpl, "12:34");
    expect(result.components).toEqual([]);
    expect(calls.some(url => url === `https://api.figma.com/v1/files/${FILE}?depth=2`)).toBe(true);
    expect(calls.some(url => url.includes("12:34") || url.includes("12%3A34") || url.includes("ids="))).toBe(false);
  });

  it("stops expansion when a nested read is rate limited", async () => {
    let nodeCalls = 0;
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      if (url.endsWith("/components") || url.endsWith("/component_sets") || url.endsWith("/styles")) {
        const key = url.endsWith("/component_sets") ? "component_sets" : url.endsWith("/styles") ? "styles" : "components";
        return jsonResponse({ meta: { [key]: [] } });
      }
      if (url.includes("?depth=2")) {
        return jsonResponse({
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "0:1",
                type: "CANVAS",
                children: [
                  { id: "4:1", type: "FRAME", name: "Nested" },
                  { id: "4:2", type: "FRAME", name: "Also nested" },
                ],
              },
            ],
          },
        });
      }
      nodeCalls += 1;
      return new Response("rate", { status: 429, headers: { "Retry-After": "5" } });
    };

    await expect(discoverFigmaFile(FILE, "token", fetchImpl)).rejects.toMatchObject({
      status: 429,
      retryAfter: "5",
    });
    expect(nodeCalls).toBe(1);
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
