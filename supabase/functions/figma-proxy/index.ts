// Proxies the Figma REST API so the personal access token never reaches the browser.
//
// Editors and admins only. Public pages render images already stored in
// figma-assets and do not call this function. verify_jwt is true, and this
// function also rejects anonymous callers (401) and viewers (403).
//
// `action: "me"` calls GET /v1/me so Settings can test the stored token.
// `action: "preview"` exports PNG previews and caches them under embeds/ in
// the private figma-assets bucket so visitors can read the stored files.
//
// Figma 429 is returned as 429 with Retry-After copied through. This function
// does not retry rate limits — the caller waits and tries again.

import {
  cacheEmbedPreviews,
  EmbedPreviewError,
  planEmbedPreviewNodes,
} from "../_shared/embedPreview.ts";
import { figmaApiError, figmaErrorHeaders } from "../_shared/figmaApiError.ts";
import { figmaFileKey, figmaNodeId } from "../_shared/parseFigmaUrl.ts";
import { proxyAccess } from "../_shared/proxyAccess.ts";
import {
  adminClient, corsHeaders, fail, getCaller, getSecret, json,
} from "../_shared/util.ts";

interface Body {
  action: "node" | "me" | "preview";
  /** Full figma.com URL — used for `node` and `preview`. */
  url?: string;
  fileKey?: string;
  nodeId?: string;
  nodeIds?: string[];
  nodeType?: string;
  variantNodeIds?: string[];
  defaultVariantNodeId?: string;
}

/**
 * Translate Figma 429/403/404 into our response. Returns null for other
 * statuses so the caller can keep its existing fallback. Does not retry.
 */
function figmaStatusResponse(
  req: Request,
  res: Response,
  target: "file" | "token",
): Response | null {
  const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), target);
  if (!mapped) return null;
  void res.body?.cancel();
  return fail(req, mapped.message, mapped.status, figmaErrorHeaders(mapped.retryAfter));
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, "Use POST", 405);

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return fail(req, "Invalid JSON body");
  }

  const access = proxyAccess(await getCaller(req));
  if (!access.ok) return fail(req, access.message, access.status);

  if (body.action === "me") return testToken(req);

  const fileKey = body.fileKey ?? (body.url ? figmaFileKey(body.url) : null);
  if (!fileKey) return fail(req, "Could not parse Figma URL");

  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);

  const headers = { "X-Figma-Token": token };

  if (body.action === "node") {
    const nodeId = body.url ? figmaNodeId(body.url) : body.nodeId ?? null;
    const apiUrl = nodeId
      ? `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`
      : `https://api.figma.com/v1/files/${fileKey}?depth=2`;

    const res = await fetch(apiUrl, { headers });
    const failure = figmaStatusResponse(req, res, "file");
    if (failure) return failure;
    if (!res.ok) return fail(req, `Figma API error ${res.status}`, 502);
    return json(req, await res.json());
  }

  if (body.action === "preview") {
    return exportPreview(req, body, fileKey, token);
  }

  return fail(req, `Unknown action: ${body.action}`);
});

async function exportPreview(
  req: Request,
  body: Body,
  fileKey: string,
  token: string,
): Promise<Response> {
  const rootNodeId = body.nodeId ?? (body.url ? figmaNodeId(body.url) : null);
  const nodeIds = planEmbedPreviewNodes({
    rootNodeId,
    nodeType: body.nodeType,
    variantNodeIds: body.variantNodeIds,
    requestedNodeIds: body.nodeIds,
    defaultVariantNodeId: body.defaultVariantNodeId,
  });
  if (nodeIds.length === 0) return fail(req, "No Figma node id to export");

  try {
    const result = await cacheEmbedPreviews({
      fileKey,
      nodeIds,
      token,
      upload: async (path, bytes) => {
        const upload = await adminClient().storage.from("figma-assets").upload(path, bytes, {
          contentType: "image/png",
          upsert: true,
        });
        if (upload.error) throw new Error(upload.error.message);
      },
    });

    if (result.rateLimited) {
      return json(req, {
        error: result.rateLimited.retryAfter
          ? `Figma rate limit reached. Retry after ${result.rateLimited.retryAfter}.`
          : "Figma rate limit reached. Wait before trying again.",
        stored: result.stored,
        missing: result.missing,
        remainingNodeIds: result.remainingNodeIds,
        retryAfter: result.rateLimited.retryAfter,
      }, 429, figmaErrorHeaders(result.rateLimited.retryAfter));
    }

    return json(req, {
      stored: result.stored,
      missing: result.missing,
      remainingNodeIds: result.remainingNodeIds,
    });
  } catch (error) {
    if (error instanceof EmbedPreviewError) {
      return fail(req, error.message, error.status, figmaErrorHeaders(error.retryAfter));
    }
    const message = error instanceof Error ? error.message : "Could not cache the Figma preview";
    return fail(req, message, 502);
  }
}

async function testToken(req: Request): Promise<Response> {
  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);

  const res = await fetch("https://api.figma.com/v1/me", {
    headers: { "X-Figma-Token": token },
  });
  const failure = figmaStatusResponse(req, res, "token");
  if (failure) return failure;
  if (!res.ok) {
    void res.body?.cancel();
    return fail(req, `Figma API error ${res.status}`, 502);
  }

  const data = await res.json() as { id?: string; handle?: string; email?: string };
  return json(req, {
    id: typeof data.id === "string" ? data.id : "",
    handle: typeof data.handle === "string" ? data.handle : "",
    email: typeof data.email === "string" ? data.email : "",
  });
}
