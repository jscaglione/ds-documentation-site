/** Client-side checks for a branding icon upload. The bucket repeats size and type. */

import { BRAND_MARK_SIZE, BRAND_UPLOAD_MAX_WIDTH } from "./branding";

export const BRAND_ICON_MAX_BYTES = 512 * 1024;
export const BRAND_ICON_MAX_KB = BRAND_ICON_MAX_BYTES / 1024;
export const BRAND_ICON_MIN_SIZE = 64;
export const BRAND_ICON_RECOMMENDED_SIZE = 256;
export const BRAND_ICON_MAX_SIZE = 2048;

export const BRAND_ICON_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg";

export const BRAND_ICON_STORED_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export type BrandIconStoredMime = (typeof BRAND_ICON_STORED_MIME)[number];

const INPUT_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/svg+xml",
]);

export interface PreparedBrandIcon {
  blob: Blob;
  mime: BrandIconStoredMime;
  width: number;
  height: number;
  ext: "png" | "jpg" | "webp";
  warning: string | null;
  rasterizedFromSvg: boolean;
}

export interface BrandIconFileDeps {
  rasterizeSvg?: (svgText: string) => Promise<{ blob: Blob; width: number; height: number }>;
}

export function brandIconTypeError(): string {
  return "Use a PNG, JPEG, WebP, or SVG image.";
}

export function brandIconSizeError(): string {
  return `Use an image of ${BRAND_ICON_MAX_KB} KB or smaller.`;
}

/** Helper copy for the upload control. Numbers come from the validation and header constants. */
export function brandIconUploadHelpText(): string {
  return `PNG, JPEG, WebP, or SVG (converted to PNG). Max ${BRAND_ICON_MAX_KB} KB. At least ${BRAND_ICON_MIN_SIZE}×${BRAND_ICON_MIN_SIZE}. ${BRAND_ICON_RECOMMENDED_SIZE}×${BRAND_ICON_RECOMMENDED_SIZE} square recommended. Shown ${BRAND_MARK_SIZE}px tall in the header, with wide logos capped at ${BRAND_UPLOAD_MAX_WIDTH}px wide.`;
}

export function brandIconDimensionError(width: number, height: number): string {
  return `Use an image at least ${BRAND_ICON_MIN_SIZE}×${BRAND_ICON_MIN_SIZE} pixels. This file is ${width}×${height}.`;
}

export function brandIconMaxDimensionError(width: number, height: number): string {
  return `Use an image no larger than ${BRAND_ICON_MAX_SIZE}×${BRAND_ICON_MAX_SIZE} pixels. This file is ${width}×${height}.`;
}

export function brandIconRecommendation(width: number, height: number): string | null {
  const square = width === height;
  const largeEnough = width >= BRAND_ICON_RECOMMENDED_SIZE && height >= BRAND_ICON_RECOMMENDED_SIZE;
  if (square && largeEnough) return null;
  if (!square && !largeEnough) {
    return `A square image of ${BRAND_ICON_RECOMMENDED_SIZE}×${BRAND_ICON_RECOMMENDED_SIZE} pixels or larger works best.`;
  }
  if (!square) return "A square image works best in the header and favicon.";
  return `An image of ${BRAND_ICON_RECOMMENDED_SIZE}×${BRAND_ICON_RECOMMENDED_SIZE} pixels or larger works best.`;
}

export function sniffBrandIconMime(bytes: Uint8Array, declared?: string | null, filename?: string | null): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  const text = decodeAscii(bytes.subarray(0, Math.min(bytes.length, 256))).trim().toLowerCase();
  if (text.startsWith("<svg") || text.startsWith("<?xml") || text.includes("<svg")) {
    return "image/svg+xml";
  }
  const declaredMime = (declared ?? "").toLowerCase();
  if (INPUT_MIME.has(declaredMime)) return declaredMime === "image/jpg" ? "image/jpeg" : declaredMime;
  const ext = (filename ?? "").split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "svg") return "image/svg+xml";
  return null;
}

export function readRasterDimensions(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  if (mime === "image/png") return readPngDimensions(bytes);
  if (mime === "image/jpeg") return readJpegDimensions(bytes);
  if (mime === "image/webp") return readWebpDimensions(bytes);
  return null;
}

export function readSvgDimensions(svgText: string): { width: number; height: number } | null {
  const viewBox = svgText.match(/viewBox\s*=\s*["']\s*([0-9.+-]+)\s+([0-9.+-]+)\s+([0-9.+-]+)\s+([0-9.+-]+)\s*["']/i);
  const widthAttr = svgText.match(/\bwidth\s*=\s*["']\s*([0-9.]+)/i);
  const heightAttr = svgText.match(/\bheight\s*=\s*["']\s*([0-9.]+)/i);
  const width = widthAttr ? Number(widthAttr[1]) : viewBox ? Number(viewBox[3]) : NaN;
  const height = heightAttr ? Number(heightAttr[1]) : viewBox ? Number(viewBox[4]) : NaN;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return { width: Math.round(width), height: Math.round(height) };
}

/**
 * SVG is never stored. The browser draws it to a PNG so scripts, event
 * handlers, foreignObject, and external references cannot run from the
 * public bucket.
 */
export async function rasterizeSvgToPng(svgText: string): Promise<{ blob: Blob; width: number; height: number }> {
  if (typeof document === "undefined") {
    throw new Error("SVG icons can only be converted in the browser.");
  }
  const parsed = readSvgDimensions(svgText) ?? { width: BRAND_ICON_RECOMMENDED_SIZE, height: BRAND_ICON_RECOMMENDED_SIZE };
  const scale = Math.min(1, BRAND_ICON_MAX_SIZE / Math.max(parsed.width, parsed.height));
  const width = Math.max(1, Math.round(parsed.width * scale));
  const height = Math.max(1, Math.round(parsed.height * scale));
  const blob = new Blob([svgText], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not convert the SVG icon.");
    ctx.drawImage(image, 0, 0, width, height);
    const png = await canvasToBlob(canvas);
    return { blob: png, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareBrandIconFile(
  file: { name?: string; type?: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> },
  deps: BrandIconFileDeps = {},
): Promise<PreparedBrandIcon> {
  if (file.size > BRAND_ICON_MAX_BYTES) throw new Error(brandIconSizeError());
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > BRAND_ICON_MAX_BYTES) throw new Error(brandIconSizeError());
  const mime = sniffBrandIconMime(bytes, file.type, file.name);
  if (!mime || !INPUT_MIME.has(mime)) throw new Error(brandIconTypeError());

  if (mime === "image/svg+xml") {
    const svgText = new TextDecoder().decode(bytes);
    if (!/<svg[\s>]/i.test(svgText)) throw new Error(brandIconTypeError());
    const rasterize = deps.rasterizeSvg ?? rasterizeSvgToPng;
    const raster = await rasterize(svgText);
    if (raster.blob.size > BRAND_ICON_MAX_BYTES) throw new Error(brandIconSizeError());
    assertDimensions(raster.width, raster.height);
    return {
      blob: raster.blob,
      mime: "image/png",
      width: raster.width,
      height: raster.height,
      ext: "png",
      warning: brandIconRecommendation(raster.width, raster.height),
      rasterizedFromSvg: true,
    };
  }

  const stored = mime === "image/jpg" ? "image/jpeg" : mime;
  if (stored !== "image/png" && stored !== "image/jpeg" && stored !== "image/webp") {
    throw new Error(brandIconTypeError());
  }
  const dimensions = readRasterDimensions(bytes, stored);
  if (!dimensions) throw new Error("Could not read the image dimensions. Try a different PNG, JPEG, or WebP file.");
  assertDimensions(dimensions.width, dimensions.height);
  return {
    blob: new Blob([bytes.slice()], { type: stored }),
    mime: stored,
    width: dimensions.width,
    height: dimensions.height,
    ext: stored === "image/png" ? "png" : stored === "image/webp" ? "webp" : "jpg",
    warning: brandIconRecommendation(dimensions.width, dimensions.height),
    rasterizedFromSvg: false,
  };
}

function assertDimensions(width: number, height: number): void {
  if (width < BRAND_ICON_MIN_SIZE || height < BRAND_ICON_MIN_SIZE) {
    throw new Error(brandIconDimensionError(width, height));
  }
  if (width > BRAND_ICON_MAX_SIZE || height > BRAND_ICON_MAX_SIZE) {
    throw new Error(brandIconMaxDimensionError(width, height));
  }
}

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  const width = readU32(bytes, 16);
  const height = readU32(bytes, 20);
  if (!width || !height) return null;
  return { width, height };
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      if (!width || !height) return null;
      return { width, height };
    }
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (size < 2) return null;
    offset += 2 + size;
  }
  return null;
}

function readWebpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  const chunk = decodeAscii(bytes.subarray(12, 16));
  if (chunk === "VP8X" && bytes.length >= 30) {
    const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
    const height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    return { width, height };
  }
  if (chunk === "VP8 " && bytes.length >= 30) {
    const width = bytes[26] | ((bytes[27] & 0x3f) << 8);
    const height = bytes[28] | ((bytes[29] & 0x3f) << 8);
    if (!width || !height) return null;
    return { width, height };
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function decodeAscii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read the SVG icon."));
    image.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(new Error("Could not convert the SVG icon."));
      else resolve(blob);
    }, "image/png");
  });
}
