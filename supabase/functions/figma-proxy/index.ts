// Proxies the Figma REST API so the personal access token never reaches the browser.
//
// Editors and admins only. Public pages render images already stored in
// figma-assets and do not call this function. verify_jwt is true, and this
// function also rejects anonymous callers (401) and viewers (403).
//
// `action: "me"` calls GET /v1/me so Settings can test the stored token.
//
// Figma 429 is returned as 429 with Retry-After copied through. This function
// does not retry rate limits — the caller waits and tries again.

import { figmaApiError, figmaErrorHeaders } from "../_shared/figmaApiError.ts";
import { figmaFileKey, figmaNodeId } from "../_shared/parseFigmaUrl.ts";
import { proxyAccess } from "../_shared/proxyAccess.ts";
import {
  corsHeaders, fail, getCaller, getSecret, json,
} from "../_shared/util.ts";

interface Body {
  action: "node" | "me";
  /** Full figma.com URL — used for `node`. */
  url?: string;
  fileKey?: string;
  nodeId?: string;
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

  return fail(req, `Unknown action: ${body.action}`);
});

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
