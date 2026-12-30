import { describe, expect, it } from "vitest";
import {
  BRAND_ICON_MAX_BYTES,
  BRAND_ICON_MAX_KB,
  BRAND_ICON_MIN_SIZE,
  BRAND_ICON_RECOMMENDED_SIZE,
  brandIconDimensionError,
  brandIconSizeError,
  brandIconTypeError,
  brandIconUploadHelpText,
  prepareBrandIconFile,
  readRasterDimensions,
  readSvgDimensions,
  sniffBrandIconMime,
} from "./brandingIconFile";
import { BRAND_MARK_SIZE, BRAND_UPLOAD_MAX_WIDTH } from "./branding";

function pngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes[16] = (width >>> 24) & 0xff;
  bytes[17] = (width >>> 16) & 0xff;
  bytes[18] = (width >>> 8) & 0xff;
  bytes[19] = width & 0xff;
  bytes[20] = (height >>> 24) & 0xff;
  bytes[21] = (height >>> 16) & 0xff;
  bytes[22] = (height >>> 8) & 0xff;
  bytes[23] = height & 0xff;
  return bytes;
}

function jpegBytes(width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
}

function fileFrom(bytes: Uint8Array, name: string, type: string) {
  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
}

describe("branding icon validation", () => {
  it("builds the upload helper note from the validation and header constants", () => {
    const note = brandIconUploadHelpText();
    expect(note).toContain("PNG, JPEG, WebP, or SVG (converted to PNG)");
    expect(note).toContain(`Max ${BRAND_ICON_MAX_KB} KB`);
    expect(note).toContain(`At least ${BRAND_ICON_MIN_SIZE}×${BRAND_ICON_MIN_SIZE}`);
    expect(note).toContain(`${BRAND_ICON_RECOMMENDED_SIZE}×${BRAND_ICON_RECOMMENDED_SIZE} square recommended`);
    expect(note).toContain(`Shown ${BRAND_MARK_SIZE}px tall in the header`);
    expect(note).toContain(`wide logos capped at ${BRAND_UPLOAD_MAX_WIDTH}px wide`);
    expect(brandIconSizeError()).toContain(`${BRAND_ICON_MAX_KB} KB`);
  });

  it("accepts PNG, JPEG, and WebP signatures and rejects other types", () => {
    expect(sniffBrandIconMime(pngBytes(256, 256), "image/png", "logo.png")).toBe("image/png");
    expect(sniffBrandIconMime(jpegBytes(128, 128), "image/jpeg", "logo.jpg")).toBe("image/jpeg");
    expect(sniffBrandIconMime(Uint8Array.from([0x47, 0x49, 0x46]), "image/gif", "logo.gif")).toBeNull();
    expect(readRasterDimensions(pngBytes(256, 128), "image/png")).toEqual({ width: 256, height: 128 });
    expect(readRasterDimensions(jpegBytes(200, 80), "image/jpeg")).toEqual({ width: 200, height: 80 });
  });

  it("rejects oversized files and undersized images with clear errors", async () => {
    const huge = pngBytes(256, 256);
    await expect(prepareBrandIconFile({
      name: "logo.png",
      type: "image/png",
      size: BRAND_ICON_MAX_BYTES + 1,
      arrayBuffer: async () => huge.buffer as ArrayBuffer,
    })).rejects.toThrow(brandIconSizeError());

    await expect(prepareBrandIconFile(fileFrom(pngBytes(32, 32), "tiny.png", "image/png")))
      .rejects.toThrow(brandIconDimensionError(32, 32));

    await expect(prepareBrandIconFile(fileFrom(Uint8Array.from([1, 2, 3, 4]), "notes.txt", "text/plain")))
      .rejects.toThrow(brandIconTypeError());
  });

  it("accepts a recommended square PNG and warns when the image is small or wide", async () => {
    const square = await prepareBrandIconFile(fileFrom(pngBytes(256, 256), "logo.png", "image/png"));
    expect(square.mime).toBe("image/png");
    expect(square.warning).toBeNull();
    expect(square.rasterizedFromSvg).toBe(false);

    const wide = await prepareBrandIconFile(fileFrom(pngBytes(320, 80), "wide.png", "image/png"));
    expect(wide.warning).toMatch(/square/i);
  });

  it("rasterizes SVG to PNG and never keeps the original SVG bytes", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><script>alert(1)</script><rect width="256" height="256" onclick="alert(1)"/><foreignObject width="10" height="10"></foreignObject><image href="https://evil.example/x.png"/></svg>`;
    expect(readSvgDimensions(svg)).toEqual({ width: 256, height: 256 });
    const prepared = await prepareBrandIconFile(
      fileFrom(new TextEncoder().encode(svg), "logo.svg", "image/svg+xml"),
      {
        rasterizeSvg: async text => {
          expect(text).toContain("<script>");
          return { blob: new Blob([pngBytes(256, 256).slice()], { type: "image/png" }), width: 256, height: 256 };
        },
      },
    );
    expect(prepared.mime).toBe("image/png");
    expect(prepared.ext).toBe("png");
    expect(prepared.rasterizedFromSvg).toBe(true);
    const stored = new Uint8Array(await prepared.blob.arrayBuffer());
    expect(stored[0]).toBe(0x89);
    expect(new TextDecoder().decode(stored)).not.toContain("<script>");
  });
});
