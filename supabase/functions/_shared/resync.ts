// Compare stored Figma-owned fields with a fresh read, and build the update
// that apply is allowed to write. Page prose (content) is never part of that
// update. An identical copy lives at supabase/functions/_shared/resync.ts.

import { figmaApiError } from "./figmaApiError.ts";
import { FigmaRequestError } from "./discover.ts";
import { styleValueKey, styleValueSummary, type StyleValue } from "./styleValue.ts";

export type SyncStatus = "unknown" | "in_sync" | "changes" | "removed";

export interface VariantPropSnapshot {
  name: string;
  type: string;
  defaultValue: string;
  options?: string[];
}

export interface FigmaOwnedSnapshot {
  name: string;
  description: string;
  variantProps: VariantPropSnapshot[];
  width: number | null;
  height: number | null;
  imageHash: string | null;
}

export interface StoredComponentSync {
  id: string;
  nodeId: string;
  displayName: string;
  content: { description?: string; body?: string };
  snapshot: FigmaOwnedSnapshot;
}

export interface LiveNode {
  nodeId: string;
  name: string;
  description: string;
  variantProps: VariantPropSnapshot[];
  width: number | null;
  height: number | null;
  imageHash: string | null;
}

export interface FieldChange {
  field: "name" | "description" | "variantProps" | "dimensions" | "thumbnail";
  before: string;
  after: string;
  /** Description is shown so Jim can see it. Apply never writes it into content. */
  applies: boolean;
}

export interface ComponentSyncDiff {
  id: string;
  nodeId: string;
  displayName: string;
  syncStatus: SyncStatus;
  changes: FieldChange[];
}

export interface StoredTokenSync {
  id: string;
  name: string;
  tokenType: string;
  value: { figmaNodeId?: string; description?: string } & Record<string, unknown>;
  snapshot: { description: string; tokenType: string };
}

export interface LiveStyle {
  nodeId: string;
  description: string;
  tokenType: string;
  value: StyleValue;
}

export interface TokenSyncDiff {
  id: string;
  name: string;
  nodeId: string;
  syncStatus: SyncStatus;
  changes: { field: "value" | "tokenType"; before: string; after: string; applies: boolean }[];
}

export interface NodeRead {
  nodes: LiveNode[];
  missingNodeIds: string[];
  rateLimited: { retryAfter: string | null; remainingNodeIds: string[] } | null;
}

const NODE_BATCH = 20;

export function diffComponent(stored: StoredComponentSync, live: LiveNode | null): ComponentSyncDiff {
  if (!live) {
    return {
      id: stored.id,
      nodeId: stored.nodeId,
      displayName: stored.displayName,
      syncStatus: "removed",
      changes: [],
    };
  }
  const before = stored.snapshot;
  const changes: FieldChange[] = [];
  if (before.name !== live.name) {
    changes.push({ field: "name", before: before.name, after: live.name, applies: true });
  }
  if (before.description !== live.description) {
    changes.push({
      field: "description",
      before: before.description,
      after: live.description,
      applies: false,
    });
  }
  if (propsKey(before.variantProps) !== propsKey(live.variantProps)) {
    changes.push({
      field: "variantProps",
      before: propsKey(before.variantProps),
      after: propsKey(live.variantProps),
      applies: true,
    });
  }
  const beforeSize = sizeKey(before.width, before.height);
  const afterSize = sizeKey(live.width, live.height);
  if (beforeSize !== afterSize) {
    changes.push({ field: "dimensions", before: beforeSize, after: afterSize, applies: true });
  }
  if (before.imageHash && live.imageHash && before.imageHash !== live.imageHash) {
    changes.push({ field: "thumbnail", before: "stored image", after: "new image", applies: true });
  }
  return {
    id: stored.id,
    nodeId: stored.nodeId,
    displayName: stored.displayName,
    syncStatus: changes.length > 0 ? "changes" : "in_sync",
    changes,
  };
}

/** Fields Jim approved. Content, slug, display name, and publish status are absent. */
export function componentApplyUpdate(
  stored: StoredComponentSync,
  live: LiveNode,
  approved: string[],
): { update: Record<string, unknown>; refreshThumbnail: boolean } {
  const allow = new Set(approved);
  const update: Record<string, unknown> = {
    figma_snapshot: {
      ...stored.snapshot,
      description: live.description,
      ...(allow.has("name") ? { name: live.name } : {}),
      ...(allow.has("variantProps") ? { variantProps: live.variantProps } : {}),
      ...(allow.has("dimensions") ? { width: live.width, height: live.height } : {}),
    },
    sync_status: "in_sync",
    removed_in_figma_at: null,
  };
  if (allow.has("name")) update.name = live.name;
  if (allow.has("variantProps")) {
    update.props = live.variantProps;
    update.variants = [];
  }
  return { update, refreshThumbnail: allow.has("thumbnail") || allow.has("dimensions") };
}

export function diffToken(stored: StoredTokenSync, live: LiveStyle | null): TokenSyncDiff {
  const nodeId = stored.value.figmaNodeId ?? "";
  if (!live) {
    return { id: stored.id, name: stored.name, nodeId, syncStatus: "removed", changes: [] };
  }
  const changes: TokenSyncDiff["changes"] = [];
  const storedKey = styleValueKey(stored.value);
  const liveKey = styleValueKey(live.value);
  if (stored.snapshot.description !== live.description || storedKey !== liveKey) {
    changes.push({
      field: "value",
      before: styleValueSummary(stored.value),
      after: styleValueSummary({ ...live.value, description: live.description }),
      applies: true,
    });
  }
  if (stored.snapshot.tokenType !== live.tokenType) {
    changes.push({
      field: "tokenType",
      before: stored.snapshot.tokenType,
      after: live.tokenType,
      applies: true,
    });
  }
  return {
    id: stored.id,
    name: stored.name,
    nodeId,
    syncStatus: changes.length > 0 ? "changes" : "in_sync",
    changes,
  };
}

export function tokenApplyUpdate(
  stored: StoredTokenSync,
  live: LiveStyle,
  approved: string[],
): Record<string, unknown> {
  const allow = new Set(approved);
  const update: Record<string, unknown> = {
    figma_snapshot: {
      description: allow.has("value") ? live.description : stored.snapshot.description,
      tokenType: allow.has("tokenType") ? live.tokenType : stored.snapshot.tokenType,
    },
    sync_status: "in_sync",
    removed_in_figma_at: null,
  };
  if (allow.has("value")) {
    update.value = { ...live.value, figmaNodeId: live.nodeId, description: live.description };
  }
  if (allow.has("tokenType")) update.token_type = live.tokenType;
  return update;
}

export async function collectNodeSummaries(
  fileKey: string,
  nodeIds: string[],
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<NodeRead> {
  const unique = dedupe(nodeIds);
  const nodes: LiveNode[] = [];
  const missingNodeIds: string[] = [];
  for (let i = 0; i < unique.length; i += NODE_BATCH) {
    const batch = unique.slice(i, i + NODE_BATCH);
    const ids = batch.map(id => encodeURIComponent(id)).join(",");
    const res = await fetchImpl(
      `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/nodes?ids=${ids}`,
      { headers: { "X-Figma-Token": token } },
    );
    const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), "file");
    if (mapped?.status === 429) {
      void res.body?.cancel();
      return {
        nodes,
        missingNodeIds,
        rateLimited: { retryAfter: mapped.retryAfter, remainingNodeIds: unique.slice(i) },
      };
    }
    if (mapped || !res.ok) {
      void res.body?.cancel();
      if (mapped) throw new FigmaRequestError(mapped.status, mapped.message, mapped.retryAfter);
      throw new FigmaRequestError(502, `Figma API error ${res.status}`, null);
    }
    const body = await res.json() as { nodes?: Record<string, { document?: unknown } | null> };
    const returned = body.nodes ?? {};
    for (const nodeId of batch) {
      const document = asRecord(returned[nodeId]?.document);
      if (!document) {
        missingNodeIds.push(nodeId);
        continue;
      }
      const box = asRecord(document.absoluteBoundingBox);
      nodes.push({
        nodeId,
        name: text(document.name) || "Untitled",
        description: text(document.description),
        variantProps: readProps(document.componentPropertyDefinitions),
        width: positive(box?.width),
        height: positive(box?.height),
        imageHash: null,
      });
    }
  }
  return { nodes, missingNodeIds, rateLimited: null };
}

function propsKey(props: VariantPropSnapshot[]): string {
  return JSON.stringify([...props].sort((a, b) => a.name.localeCompare(b.name)));
}

function sizeKey(width: number | null, height: number | null): string {
  return `${width ?? "?"}×${height ?? "?"}`;
}

function dedupe(ids: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function readProps(value: unknown): VariantPropSnapshot[] {
  const defs = asRecord(value);
  if (!defs) return [];
  const props: VariantPropSnapshot[] = [];
  for (const [key, entry] of Object.entries(defs)) {
    const row = asRecord(entry);
    const name = key.replace(/#\d+$/, "");
    if (!name || !row) continue;
    props.push({
      name,
      type: text(row.type) || "UNKNOWN",
      defaultValue: row.defaultValue == null ? "" : String(row.defaultValue),
      options: Array.isArray(row.variantOptions) ? row.variantOptions.map(option => String(option)) : undefined,
    });
  }
  return props;
}

function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}
