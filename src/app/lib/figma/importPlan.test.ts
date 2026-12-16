import { describe, expect, it } from "vitest";
import { fetchComponentImages, mapStylesToTokenDrafts, nameImportBatch } from "./importPlan";

const FILE = "Abcdefghijklmnop123456";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("nameImportBatch", () => {
  it("names the first Button as Button and the second as Button 2", () => {
    const named = nameImportBatch([
      { nodeId: "1:1", name: "Button" },
      { nodeId: "1:2", name: "Button" },
    ]);
    expect(named.map(row => ({ displayName: row.displayName, slug: row.slug, renamed: row.renamed }))).toEqual([
      { displayName: "Button", slug: "button", renamed: false },
      { displayName: "Button 2", slug: "button-2", renamed: true },
    ]);
  });

  it("continues from names that already exist", () => {
    const named = nameImportBatch(
      [
        { nodeId: "1:1", name: "Button" },
        { nodeId: "1:2", name: "Button" },
      ],
      { displayNames: ["Button"], slugs: ["button"] },
    );
    expect(named.map(row => row.displayName)).toEqual(["Button 2", "Button 3"]);
    expect(named.map(row => row.slug)).toEqual(["button-2", "button-3"]);
  });
});

describe("mapStylesToTokenDrafts", () => {
  it("maps color, text, and effect styles to draft tokens and skips grid", () => {
    const drafts = mapStylesToTokenDrafts([
      { nodeId: "2:1", name: "Color/Primary", description: "Brand", tokenType: "color" },
      { nodeId: "2:2", name: "Body", description: "", tokenType: "typography" },
      { nodeId: "2:3", name: "Shadow/Soft", description: "Card", tokenType: "effect" },
      { nodeId: "2:4", name: "Layout", description: "", tokenType: "grid" },
    ]);
    expect(drafts).toEqual([
      {
        nodeId: "2:1",
        collection: "Color",
        name: "Primary",
        tokenType: "color",
        description: "Brand",
        mode: "",
        status: "draft",
        value: { figmaNodeId: "2:1", description: "Brand" },
      },
      {
        nodeId: "2:2",
        collection: "",
        name: "Body",
        tokenType: "typography",
        description: "",
        mode: "",
        status: "draft",
        value: { figmaNodeId: "2:2", description: "" },
      },
      {
        nodeId: "2:3",
        collection: "Shadow",
        name: "Soft",
        tokenType: "effect",
        description: "Card",
        mode: "",
        status: "draft",
        value: { figmaNodeId: "2:3", description: "Card" },
      },
    ]);
  });
});

describe("fetchComponentImages", () => {
  it("batches png exports and keeps finished URLs when Figma returns 429", async () => {
    const calls: string[] = [];
    const ids = Array.from({ length: 12 }, (_, index) => `1:${index + 1}`);
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      expect(url).toContain("format=png");
      expect(url).toContain("scale=1");
      if (calls.length === 1) {
        const images: Record<string, string> = {};
        for (let index = 1; index <= 10; index += 1) images[`1:${index}`] = `https://cdn.example/${index}.png`;
        return jsonResponse({ images });
      }
      return new Response("slow", { status: 429, headers: { "Retry-After": "9" } });
    };

    const result = await fetchComponentImages(FILE, ids, "token", fetchImpl);
    expect(calls).toHaveLength(2);
    expect(result.urls).toHaveLength(10);
    expect(result.urls[0]).toEqual({ nodeId: "1:1", url: "https://cdn.example/1.png" });
    expect(result.rateLimited).toEqual({
      retryAfter: "9",
      remainingNodeIds: ["1:11", "1:12"],
    });
  });

  it("does not call Figma when there are no nodes", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return jsonResponse({});
    };
    await expect(fetchComponentImages(FILE, [], "token", fetchImpl)).resolves.toEqual({
      urls: [],
      missing: [],
      rateLimited: null,
    });
    expect(calls).toBe(0);
  });
});
