import { describe, expect, it } from "vitest";
import {
  cacheEmbedPreviews,
  capPreviewBatch,
  EMBED_PREVIEW_BATCH,
  EMBED_PREVIEW_MAX_NODES,
  EmbedPreviewError,
  embedPreviewStoragePath,
  fetchEmbedPreviewImages,
  isEmbedPreviewPath,
  planEmbedPreviewNodes,
  shouldExportEmbedPreview,
} from "./embedPreview";

const FILE = "Abcdefghijklmnop123456";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function pngResponse(): Response {
  return new Response(new Uint8Array([137, 80, 78, 71]), {
    status: 200,
    headers: { "content-type": "image/png" },
  });
}

describe("embed preview paths and planning", () => {
  it("builds a stable Storage path that loaders can look up by file and node", () => {
    expect(embedPreviewStoragePath(FILE, "12:34")).toBe(`embeds/${FILE}/12-34.png`);
    expect(isEmbedPreviewPath(`embeds/${FILE}/12-34.png`)).toBe(true);
    expect(isEmbedPreviewPath(`${FILE}/12-34.png`)).toBe(false);
    expect(isEmbedPreviewPath("embeds/../secret.png")).toBe(false);
  });

  it("exports the default variant first, then the rest of a COMPONENT_SET", () => {
    expect(planEmbedPreviewNodes({
      rootNodeId: "1:1",
      nodeType: "COMPONENT_SET",
      variantNodeIds: ["1:2", "1:3", "1:4"],
      defaultVariantNodeId: "1:3",
    })).toEqual(["1:3", "1:2", "1:4", "1:1"]);
  });

  it("exports only the requested variant on a switch or refresh", () => {
    expect(planEmbedPreviewNodes({
      rootNodeId: "1:1",
      nodeType: "COMPONENT_SET",
      variantNodeIds: ["1:2", "1:3"],
      requestedNodeIds: ["1:3"],
    })).toEqual(["1:3"]);
  });

  it("caps one invocation so a large component set cannot time out", () => {
    const ids = Array.from({ length: 25 }, (_, index) => `1:${index + 1}`);
    const capped = capPreviewBatch(ids);
    expect(capped.batch).toHaveLength(EMBED_PREVIEW_MAX_NODES);
    expect(capped.remainingNodeIds).toEqual(["1:21", "1:22", "1:23", "1:24", "1:25"]);
  });

  it("never lets a visitor export, and lets an editor export on a miss or refresh", () => {
    expect(shouldExportEmbedPreview({ canEdit: false, cachedUrl: null })).toBe(false);
    expect(shouldExportEmbedPreview({ canEdit: false, cachedUrl: "https://cdn.example/a.png", force: true })).toBe(false);
    expect(shouldExportEmbedPreview({ canEdit: true, cachedUrl: "https://cdn.example/a.png" })).toBe(false);
    expect(shouldExportEmbedPreview({ canEdit: true, cachedUrl: null })).toBe(true);
    expect(shouldExportEmbedPreview({ canEdit: true, cachedUrl: "https://cdn.example/a.png", force: true })).toBe(true);
  });
});

describe("fetchEmbedPreviewImages", () => {
  it("batches png exports from /v1/images", async () => {
    const calls: string[] = [];
    const ids = Array.from({ length: 12 }, (_, index) => `1:${index + 1}`);
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      expect(url).toContain(`/v1/images/${FILE}`);
      expect(url).toContain("format=png");
      const images: Record<string, string> = {};
      const batch = calls.length === 1 ? ids.slice(0, EMBED_PREVIEW_BATCH) : ids.slice(EMBED_PREVIEW_BATCH);
      for (const id of batch) images[id] = `https://cdn.example/${id}.png`;
      return jsonResponse({ images });
    };

    const result = await fetchEmbedPreviewImages(FILE, ids, "token", fetchImpl);
    expect(calls).toHaveLength(2);
    expect(result.urls).toHaveLength(12);
    expect(result.rateLimited).toBeNull();
  });

  it("passes a 429 through with Retry-After and does not retry", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("slow", { status: 429, headers: { "Retry-After": "12" } });
    };
    const result = await fetchEmbedPreviewImages(FILE, ["1:1", "1:2"], "token", fetchImpl);
    expect(calls).toBe(1);
    expect(result.rateLimited).toEqual({
      retryAfter: "12",
      remainingNodeIds: ["1:1", "1:2"],
    });
  });

  it("passes 403 and 404 through as structured errors", async () => {
    await expect(fetchEmbedPreviewImages(FILE, ["1:1"], "token", async () => new Response("no", { status: 403 })))
      .rejects.toMatchObject({ status: 403, name: "EmbedPreviewError" });
    await expect(fetchEmbedPreviewImages(FILE, ["1:1"], "token", async () => new Response("no", { status: 404 })))
      .rejects.toBeInstanceOf(EmbedPreviewError);
    try {
      await fetchEmbedPreviewImages(FILE, ["1:1"], "token", async () => new Response("no", { status: 404 }));
    } catch (error) {
      expect(error).toMatchObject({ status: 404 });
      expect((error as Error).message).toMatch(/404/);
    }
  });
});

describe("cacheEmbedPreviews", () => {
  it("uploads exported PNGs to the embed Storage path", async () => {
    const uploaded: string[] = [];
    const result = await cacheEmbedPreviews({
      fileKey: FILE,
      nodeIds: ["1:2"],
      token: "token",
      fetchImpl: async () => jsonResponse({ images: { "1:2": "https://cdn.example/1-2.png" } }),
      downloadImpl: async () => pngResponse(),
      upload: async path => { uploaded.push(path); },
    });
    expect(uploaded).toEqual([`embeds/${FILE}/1-2.png`]);
    expect(result.stored).toEqual([{ nodeId: "1:2", path: `embeds/${FILE}/1-2.png` }]);
    expect(result.remainingNodeIds).toEqual([]);
  });

  it("returns remaining ids after the per-request cap", async () => {
    const ids = Array.from({ length: 22 }, (_, index) => `1:${index + 1}`);
    const result = await cacheEmbedPreviews({
      fileKey: FILE,
      nodeIds: ids,
      token: "token",
      fetchImpl: async input => {
        const url = new URL(String(input));
        const requested = (url.searchParams.get("ids") ?? "").split(",");
        const images: Record<string, string> = {};
        for (const id of requested) images[id] = `https://cdn.example/${id}.png`;
        return jsonResponse({ images });
      },
      downloadImpl: async () => pngResponse(),
      upload: async () => {},
    });
    expect(result.stored).toHaveLength(EMBED_PREVIEW_MAX_NODES);
    expect(result.remainingNodeIds).toEqual(["1:21", "1:22"]);
  });

  it("keeps already stored files and reports a 429 without retrying", async () => {
    let imageCalls = 0;
    const result = await cacheEmbedPreviews({
      fileKey: FILE,
      nodeIds: Array.from({ length: 12 }, (_, index) => `1:${index + 1}`),
      token: "token",
      fetchImpl: async () => {
        imageCalls += 1;
        if (imageCalls === 1) {
          const images: Record<string, string> = {};
          for (let index = 1; index <= 10; index += 1) images[`1:${index}`] = `https://cdn.example/${index}.png`;
          return jsonResponse({ images });
        }
        return new Response("slow", { status: 429, headers: { "Retry-After": "9" } });
      },
      downloadImpl: async () => pngResponse(),
      upload: async () => {},
    });
    expect(imageCalls).toBe(2);
    expect(result.stored).toHaveLength(10);
    expect(result.rateLimited).toEqual({
      retryAfter: "9",
      remainingNodeIds: ["1:11", "1:12"],
    });
  });
});
