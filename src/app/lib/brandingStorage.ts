import {
  BRANDING_BUCKET,
  isSafeBrandingPath,
  isUploadBrandIcon,
  parseBrandIcon,
  type BrandIcon,
  type BrandUploadIcon,
} from "./branding";
import { brandIconSizeError, prepareBrandIconFile, type BrandIconFileDeps, type PreparedBrandIcon } from "./brandingIconFile";
import { supabase } from "./supabase";

export interface BrandingStorageClient {
  upload: (
    path: string,
    body: Blob,
    options: { contentType: string; upsert: boolean; cacheControl: string },
  ) => Promise<{ error: { message: string } | null }>;
  remove: (paths: string[]) => Promise<{ error: { message: string } | null }>;
}

export function createBrandingObjectPath(ext: PreparedBrandIcon["ext"], id = randomId()): string {
  return `icon/${id}.${ext}`;
}

export function brandingStorageClient(
  client: { storage: { from: (bucket: string) => {
    upload: BrandingStorageClient["upload"];
    remove: BrandingStorageClient["remove"];
  } } } | null = supabase,
): BrandingStorageClient {
  if (!client) {
    return {
      upload: async () => ({ error: { message: "Supabase is not configured" } }),
      remove: async () => ({ error: { message: "Supabase is not configured" } }),
    };
  }
  const bucket = client.storage.from(BRANDING_BUCKET);
  return {
    upload: (path, body, options) => bucket.upload(path, body, options),
    remove: paths => bucket.remove(paths),
  };
}

export async function uploadBrandIconFile(
  file: { name?: string; type?: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> },
  fallbackPreset: BrandUploadIcon["fallbackPreset"],
  client: BrandingStorageClient = brandingStorageClient(),
  deps: BrandIconFileDeps = {},
  now = () => new Date().toISOString(),
): Promise<{ icon: BrandUploadIcon; warning: string | null }> {
  const prepared = await prepareBrandIconFile(file, deps);
  const path = createBrandingObjectPath(prepared.ext);
  const uploaded = await client.upload(path, prepared.blob, {
    contentType: prepared.mime,
    upsert: false,
    cacheControl: "31536000",
  });
  if (uploaded.error) {
    throw new Error(storageErrorMessage(uploaded.error.message));
  }
  return {
    icon: {
      type: "upload",
      path,
      width: prepared.width,
      height: prepared.height,
      mime: prepared.mime,
      updatedAt: now(),
      fallbackPreset,
    },
    warning: prepared.warning,
  };
}

export async function removeBrandIconObject(
  path: string | null | undefined,
  client: BrandingStorageClient = brandingStorageClient(),
): Promise<void> {
  if (!path || !isSafeBrandingPath(path)) return;
  const removed = await client.remove([path]);
  if (removed.error) {
    // A leftover object is preferable to blocking the branding save.
    return;
  }
}

export async function replaceBrandIcon(
  file: { name?: string; type?: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> },
  current: BrandIcon,
  client: BrandingStorageClient = brandingStorageClient(),
  deps: BrandIconFileDeps = {},
): Promise<{ icon: BrandUploadIcon; warning: string | null; previousPath: string | null }> {
  const fallbackPreset = current.type === "preset" ? current.name : current.fallbackPreset;
  const uploaded = await uploadBrandIconFile(file, fallbackPreset, client, deps);
  const previousPath = isUploadBrandIcon(current) ? current.path : null;
  return { ...uploaded, previousPath };
}

export async function clearUploadedBrandIcon(
  current: BrandIcon,
): Promise<BrandIcon> {
  const parsed = parseBrandIcon(current);
  if (parsed.type !== "upload") return parsed;
  return { type: "preset", name: parsed.fallbackPreset ?? "default" };
}

export async function cleanupReplacedBrandIcon(
  previousPath: string | null | undefined,
  next: BrandIcon,
  client: BrandingStorageClient = brandingStorageClient(),
): Promise<void> {
  if (!previousPath) return;
  if (next.type === "upload" && next.path === previousPath) return;
  await removeBrandIconObject(previousPath, client);
}

function storageErrorMessage(message: string): string {
  if (/bucket/i.test(message) && /not found|does not exist/i.test(message)) {
    return "The branding storage bucket is not available yet. Apply the latest Supabase migration, then try again.";
  }
  if (/mime|content type|not allowed/i.test(message)) {
    return "Use a PNG, JPEG, or WebP image.";
  }
  if (/size|too large|maximum/i.test(message)) {
    return brandIconSizeError();
  }
  if (/row-level security|not authorized|403/i.test(message)) {
    return "Only admins can upload a branding icon.";
  }
  return message || "Could not upload the icon.";
}

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `icon-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
