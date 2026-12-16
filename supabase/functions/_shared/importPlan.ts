// Turn a Figma selection into draft rows and thumbnail URLs.
// An identical copy lives at supabase/functions/_shared/importPlan.ts.
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// Image export stops on 429 and returns the URLs already received. It does not retry.

import { nextAvailableComponent, type TakenComponentNames } from "./componentName.ts";
import { figmaApiError } from "./figmaApiError.ts";
import { styleValueFromNode, type StyleValue } from "./styleValue.ts";

export type TokenKind = "color" | "typography" | "effect";

export class ImportRequestError extends Error {
  status: number;
  retryAfter: string | null;

  constructor(status: number, message: string, retryAfter: string | null) {
    super(message);
    this.name = "ImportRequestError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export const IMAGE_BATCH = 10;

export interface NamedImport<T extends { nodeId: string; name: string }> {
  item: T;
  displayName: string;
  slug: string;
  renamed: boolean;
}

export interface TokenDraft {
  nodeId: string;
  collection: string;
  name: string;
  tokenType: TokenKind;
  description: string;
  mode: "";
  status: "draft";
  /** Paint, type, or effect fields. Identity only until a node read fills them. */
  value: StyleValue;
}

export interface ImageFetchResult {
  urls: { nodeId: string; url: string }[];
  missing: string[];
  rateLimited: { retryAfter: string | null; remainingNodeIds: string[] } | null;
}

/** Number every selected component, including two copies of the same name in one batch. */
export function nameImportBatch<T extends { nodeId: string; name: string }>(
  items: T[],
  taken: TakenComponentNames = {},
): NamedImport<T>[] {
  const displayNames = [...(taken.displayNames ?? [])];
  const slugs = [...(taken.slugs ?? [])];
  return items.map(item => {
    const identity = nextAvailableComponent(item.name, { displayNames, slugs });
    displayNames.push(identity.displayName);
    slugs.push(identity.slug);
    return {
      item,
      displayName: identity.displayName,
      slug: identity.slug,
      renamed: identity.displayName !== identity.name,
    };
  });
}

/** Color, text, and effect styles become draft tokens. Grid styles are ignored. */
export function mapStylesToTokenDrafts(styles: {
  nodeId: string;
  name: string;
  description: string;
  tokenType: string;
}[]): TokenDraft[] {
  const drafts: TokenDraft[] = [];
  const seen = new Set<string>();
  for (const style of styles) {
    if (!isTokenKind(style.tokenType) || !style.nodeId) continue;
    const parts = style.name.split("/").map(part => part.trim()).filter(Boolean);
    const collection = parts.length > 1 ? parts[0] : "";
    const name = parts.length > 1 ? parts.slice(1).join(" / ") : (style.name.trim() || "Untitled");
    const key = `${collection}\0${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    drafts.push({
      nodeId: style.nodeId,
      collection,
      name,
      tokenType: style.tokenType,
      description: style.description,
      mode: "",
      status: "draft",
      value: { figmaNodeId: style.nodeId, description: style.description },
    });
  }
  return drafts;
}

/** Replace the placeholder value with the fields read from the style node. */
export function applyStyleDocument(draft: TokenDraft, document: unknown): TokenDraft {
  return {
    ...draft,
    value: styleValueFromNode(draft.nodeId, draft.description, document, draft.tokenType),
  };
}

export function tokenIdentity(draft: Pick<TokenDraft, "collection" | "name">): string {
  return `${draft.collection}\0${draft.name}\0`;
}

/**
 * PNG thumbnail URLs from the Figma images API. scale=1 keeps the payload small.
 * A 429 returns URLs from finished batches and the node ids still waiting.
 */
export async function fetchComponentImages(
  fileKey: string,
  nodeIds: string[],
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageFetchResult> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of nodeIds) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }

  const urls: { nodeId: string; url: string }[] = [];
  const missing: string[] = [];

  for (let i = 0; i < unique.length; i += IMAGE_BATCH) {
    const batch = unique.slice(i, i + IMAGE_BATCH);
    const query = batch.map(id => encodeURIComponent(id)).join(",");
    const endpoint = `https://api.figma.com/v1/images/${encodeURIComponent(fileKey)}?ids=${query}&format=png&scale=1`;
    let res: Response;
    try {
      res = await fetchImpl(endpoint, { headers: { "X-Figma-Token": token } });
    } catch {
      for (const nodeId of batch) missing.push(nodeId);
      continue;
    }

    const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), "file");
    if (mapped?.status === 429) {
      void res.body?.cancel();
      return {
        urls,
        missing,
        rateLimited: {
          retryAfter: mapped.retryAfter,
          remainingNodeIds: unique.slice(i),
        },
      };
    }
    if (mapped || !res.ok) {
      void res.body?.cancel();
      if (mapped) throw new ImportRequestError(mapped.status, mapped.message, mapped.retryAfter);
      throw new ImportRequestError(502, `Figma API error ${res.status}`, null);
    }

    const body = await res.json() as { images?: Record<string, string | null> };
    const images = body.images ?? {};
    for (const nodeId of batch) {
      const url = images[nodeId] ?? images[nodeId.replace(/:/g, "-")] ?? null;
      if (url) urls.push({ nodeId, url });
      else missing.push(nodeId);
    }
  }

  return { urls, missing, rateLimited: null };
}

function isTokenKind(value: string): value is TokenKind {
  return value === "color" || value === "typography" || value === "effect";
}
