import { describe, expect, it, vi } from "vitest";
import { presetBrandIcon } from "./branding";
import {
  cleanupReplacedBrandIcon,
  clearUploadedBrandIcon,
  replaceBrandIcon,
  uploadBrandIconFile,
  type BrandingStorageClient,
} from "./brandingStorage";

function pngFile() {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes[19] = 255;
  bytes[18] = 0;
  bytes[23] = 255;
  return {
    name: "logo.png",
    type: "image/png",
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
}

function mockClient() {
  const uploaded: string[] = [];
  const removed: string[] = [];
  const client: BrandingStorageClient = {
    upload: vi.fn(async (path: string) => {
      uploaded.push(path);
      return { error: null };
    }),
    remove: vi.fn(async (paths: string[]) => {
      removed.push(...paths);
      return { error: null };
    }),
  };
  return { client, uploaded, removed };
}

describe("branding icon storage flows", () => {
  it("uploads a unique object and records the fallback preset", async () => {
    const { client, uploaded } = mockClient();
    const result = await uploadBrandIconFile(pngFile(), "Layers", client, {}, () => "2026-12-30T00:00:00.000Z");
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]).toMatch(/^icon\/.+\.png$/);
    expect(result.icon).toMatchObject({
      type: "upload",
      path: uploaded[0],
      width: 255,
      height: 255,
      mime: "image/png",
      fallbackPreset: "Layers",
    });
  });

  it("replaces an upload and removes the previous object", async () => {
    const { client, uploaded, removed } = mockClient();
    const first = await uploadBrandIconFile(pngFile(), "Gem", client);
    const replaced = await replaceBrandIcon(pngFile(), first.icon, client);
    expect(replaced.previousPath).toBe(first.icon.path);
    expect(replaced.icon.path).not.toBe(first.icon.path);
    await cleanupReplacedBrandIcon(replaced.previousPath, replaced.icon, client);
    expect(uploaded).toHaveLength(2);
    expect(removed).toEqual([first.icon.path]);
  });

  it("removes an upload back to the previous preset", async () => {
    const current = {
      type: "upload" as const,
      path: "icon/old.png",
      updatedAt: "1",
      fallbackPreset: "Sparkles" as const,
    };
    await expect(clearUploadedBrandIcon(current)).resolves.toEqual(presetBrandIcon("Sparkles"));
    await expect(clearUploadedBrandIcon({
      type: "upload",
      path: "icon/old.png",
      updatedAt: "1",
    })).resolves.toEqual(presetBrandIcon());
  });
});
