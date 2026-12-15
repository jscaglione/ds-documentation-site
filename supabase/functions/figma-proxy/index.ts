// Proxies the Figma REST API so the personal access token never reaches the browser.
//
// Anonymous callers are allowed, because rendered component previews appear on
// every public doc page. To stop this becoming an open proxy to the whole Figma
// account, an anonymous caller may only request a file key that already appears
// in the saved doc_state.figma_blocks. Editors (who are importing a brand-new
// block that has not been saved yet) may request any file key.
//
// `action: "me"` is editors and admins only. It calls GET /v1/me so Settings
// can test the stored token. It does not take a file key.
//
// Figma 429 is returned as 429 with Retry-After copied through. This function
// does not retry rate limits — the caller waits and tries again.

import { figmaApiError, figmaErrorHeaders } from "../../../src/app/lib/figma/figmaApiError.ts";
import { figmaFileKey, figmaNodeId } from "../../../src/app/lib/figma/parseFigmaUrl.ts";
import {
  adminClient, canEdit, corsHeaders, fail, getCaller, getSecret, json, type Caller,
} from "../_shared/util.ts";

interface Body {
  action: "node" | "image" | "me";
  /** Full figma.com URL — used for `node`, and to derive the file key. */
  url?: string;
  /** For `image`: the specific node to render (may differ from the URL's node). */
  fileKey?: string;
  nodeId?: string;
  format?: "png" | "svg";
}

/** File keys referenced by blocks that have already been saved. */
async function savedFileKeys(): Promise<Set<string>> {
  const { data } = await adminClient()
    .from("doc_state")
    .select("figma_blocks")
    .eq("id", "global")
    .single();

  const blocks = (data?.figma_blocks ?? []) as Array<{ url?: string }>;
  const keys = new Set<string>();
  for (const b of blocks) {
    const key = b.url ? figmaFileKey(b.url) : null;
    if (key) keys.add(key);
  }
  return keys;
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

  const caller = await getCaller(req);

  if (body.action === "me") return testToken(req, caller);

  const fileKey = body.fileKey ?? (body.url ? figmaFileKey(body.url) : null);
  if (!fileKey) return fail(req, "Could not parse Figma URL");

  if (!canEdit(caller) && !(await savedFileKeys()).has(fileKey)) {
    return fail(req, "This Figma file is not referenced by any published page", 403);
  }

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

  if (body.action === "image") {
    if (!body.nodeId) return fail(req, "nodeId is required for action=image");
    const format = body.format === "svg" ? "svg" : "png";
    const scale = format === "png" ? "&scale=2" : "";
    const res = await fetch(
      `https://api.figma.com/v1/images/${fileKey}?ids=${encodeURIComponent(body.nodeId)}&format=${format}${scale}`,
      { headers },
    );
    const failure = figmaStatusResponse(req, res, "file");
    if (failure) return failure;
    if (!res.ok) return json(req, { url: null });

    const data = await res.json() as { images?: Record<string, string | null> };
    const url =
      data.images?.[body.nodeId] ??
      data.images?.[body.nodeId.replace(/:/g, "-")] ??
      null;

    // SVGs are fetched and returned inline: the client rewrites them for text
    // overrides, and figma's S3 URLs do not send permissive CORS headers.
    if (url && format === "svg") {
      const svgRes = await fetch(url);
      if (svgRes.ok) return json(req, { url, svg: await svgRes.text() });
    }
    return json(req, { url });
  }

  return fail(req, `Unknown action: ${body.action}`);
});

async function testToken(req: Request, caller: Caller): Promise<Response> {
  if (!canEdit(caller)) return fail(req, "Only an editor or admin can test the Figma token", 403);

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
