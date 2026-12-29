// Per-page Figma embed preview export, cache paths, and client policy.
// An identical copy lives at supabase/functions/_shared/embedPreview.ts because
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// Image export stops on 429/403/404 and does not retry.

import { figmaApiError } from "./figmaApiError.ts";

export const EMBED_PREVIEW_PREFIX = "embeds";
/** Figma image ids per `/v1/images` request. Matches the importer batch size. */
export const EMBED_PREVIEW_BATCH = 10;
/** Cap one proxy invocation so a large COMPONENT_SET cannot time out. */
export const EMBED_PREVIEW_MAX_NODES = 20;

export class EmbedPreviewError extends Error {
  status: number;
  retryAfter: string | null;

  constructor(status: number, message: string, retryAfter: string | null) {
    super(message);
    this.name = "EmbedPreviewError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export interface EmbedPreviewImageResult {
  urls: { nodeId: string; url: string }[];
  missing: string[];
  remainingNodeIds: string[];
  rateLimited: { retryAfter: string | null; remainingNodeIds: string[] } | null;
}

export interface CachedEmbedPreview {
  nodeId: string;
  path: string;
}

export interface CacheEmbedPreviewResult {
  stored: CachedEmbedPreview[];
  missing: string[];
  remainingNodeIds: string[];
  rateLimited: { retryAfter: string | null; remainingNodeIds: string[] } | null;
}

export interface PlanEmbedPreviewInput {
  rootNodeId: string | null;
  nodeType?: string | null;
  variantNodeIds?: string[];
  requestedNodeIds?: string[];
  defaultVariantNodeId?: string | null;
}

/** Keep Storage object names to a conservative charset. */
export function sanitizeStorageSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "-");
}

/** `embeds/{fileKey}/{nodeId with : replaced by -}.png` */
export function embedPreviewStoragePath(fileKey: string, nodeId: string): string {
  const key = sanitizeStorageSegment(fileKey.trim());
  const node = sanitizeStorageSegment(nodeId.trim().replace(/:/g, "-"));
  return `${EMBED_PREVIEW_PREFIX}/${key}/${node}.png`;
}

export function isEmbedPreviewPath(path: string): boolean {
  if (!path.startsWith(`${EMBED_PREVIEW_PREFIX}/`)) return false;
  if (path.includes("..") || path.includes("//")) return false;
  return /^embeds\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+\.png$/.test(path);
}

export function uniqueNodeIds(ids: Array<string | null | undefined>): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const trimmed = id?.trim() ?? "";
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

/**
 * Import exports the default/selected variant first, then the other variants.
 * A variant switch or refresh passes `requestedNodeIds` and exports only those.
 */
export function planEmbedPreviewNodes(input: PlanEmbedPreviewInput): string[] {
  if (input.requestedNodeIds?.length) return uniqueNodeIds(input.requestedNodeIds);

  const variants = uniqueNodeIds(input.variantNodeIds ?? []);
  if (input.nodeType === "COMPONENT_SET" && variants.length > 0) {
    const preferred = input.defaultVariantNodeId && variants.includes(input.defaultVariantNodeId)
      ? input.defaultVariantNodeId
      : variants[0];
    return uniqueNodeIds([preferred, ...variants, input.rootNodeId]);
  }

  return uniqueNodeIds([input.rootNodeId, input.defaultVariantNodeId]);
}

export function capPreviewBatch(
  ids: string[],
  max = EMBED_PREVIEW_MAX_NODES,
): { batch: string[]; remainingNodeIds: string[] } {
  const unique = uniqueNodeIds(ids);
  const limit = Math.max(1, max);
  return {
    batch: unique.slice(0, limit),
    remainingNodeIds: unique.slice(limit),
  };
}

/** Visitors never export. Editors export on a cache miss or an explicit refresh. */
export function shouldExportEmbedPreview(options: {
  canEdit: boolean;
  cachedUrl: string | null;
  force?: boolean;
}): boolean {
  if (!options.canEdit) return false;
  if (options.force) return true;
  return !options.cachedUrl;
}

export function previewExportErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Could not export the Figma preview.";
}

/**
 * PNG URLs from Figma `/v1/images/:fileKey`. Stops on 429 and throws on 403/404.
 * Does not retry.
 */
export async function fetchEmbedPreviewImages(
  fileKey: string,
  nodeIds: string[],
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<EmbedPreviewImageResult> {
  const unique = uniqueNodeIds(nodeIds);
  const urls: { nodeId: string; url: string }[] = [];
  const missing: string[] = [];

  for (let i = 0; i < unique.length; i += EMBED_PREVIEW_BATCH) {
    const batch = unique.slice(i, i + EMBED_PREVIEW_BATCH);
    const query = batch.map(id => encodeURIComponent(id)).join(",");
    const endpoint =
      `https://api.figma.com/v1/images/${encodeURIComponent(fileKey)}?ids=${query}&format=png&scale=1`;

    let res: Response;
    try {
      res = await fetchImpl(endpoint, { headers: { "X-Figma-Token": token } });
    } catch {
      throw new EmbedPreviewError(502, "Could not reach Figma to export the preview.", null);
    }

    const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), "file");
    if (mapped?.status === 429) {
      void res.body?.cancel();
      return {
        urls,
        missing,
        remainingNodeIds: unique.slice(i),
        rateLimited: {
          retryAfter: mapped.retryAfter,
          remainingNodeIds: unique.slice(i),
        },
      };
    }
    if (mapped) {
      void res.body?.cancel();
      throw new EmbedPreviewError(mapped.status, mapped.message, mapped.retryAfter);
    }
    if (!res.ok) {
      void res.body?.cancel();
      throw new EmbedPreviewError(502, `Figma API error ${res.status}`, null);
    }

    const body = await res.json() as { images?: Record<string, string | null> };
    const images = body.images ?? {};
    for (const nodeId of batch) {
      const url = images[nodeId] ?? images[nodeId.replace(/:/g, "-")] ?? null;
      if (url) urls.push({ nodeId, url });
      else missing.push(nodeId);
    }
  }

  return { urls, missing, remainingNodeIds: [], rateLimited: null };
}

/** Download each exported PNG and write it to the embed preview path. */
export async function cacheEmbedPreviews(options: {
  fileKey: string;
  nodeIds: string[];
  token: string;
  fetchImpl?: typeof fetch;
  downloadImpl?: typeof fetch;
  upload: (path: string, bytes: Uint8Array) => Promise<void>;
}): Promise<CacheEmbedPreviewResult> {
  const capped = capPreviewBatch(options.nodeIds);
  const fetched = await fetchEmbedPreviewImages(
    options.fileKey,
    capped.batch,
    options.token,
    options.fetchImpl ?? fetch,
  );

  const stored: CachedEmbedPreview[] = [];
  const missing = [...fetched.missing];
  const download = options.downloadImpl ?? fetch;

  for (const hit of fetched.urls) {
    const path = embedPreviewStoragePath(options.fileKey, hit.nodeId);
    try {
      const image = await download(hit.url);
      if (!image.ok) {
        missing.push(hit.nodeId);
        continue;
      }
      const bytes = new Uint8Array(await image.arrayBuffer());
      await options.upload(path, bytes);
      stored.push({ nodeId: hit.nodeId, path });
    } catch {
      missing.push(hit.nodeId);
    }
  }

  const remainingNodeIds = uniqueNodeIds([
    ...fetched.remainingNodeIds,
    ...capped.remainingNodeIds,
  ]);

  return {
    stored,
    missing: uniqueNodeIds(missing),
    remainingNodeIds,
    rateLimited: fetched.rateLimited,
  };
}
