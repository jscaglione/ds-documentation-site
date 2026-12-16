// Discovery and preview for Figma import. Editors and admins only.
// Reads the Figma token on the server. Does not write to the database and
// does not export images. A 429 is returned as 429 with Retry-After; this
// function does not retry.

import { FigmaRequestError, discoverFigmaFile, previewFigmaNodes } from "../_shared/discover.ts";
import { figmaErrorHeaders } from "../_shared/figmaApiError.ts";
import { parseFigmaUrl } from "../_shared/parseFigmaUrl.ts";
import {
  adminClient, canEdit, corsHeaders, fail, getCaller, getSecret, json,
} from "../_shared/util.ts";

interface Body {
  action?: "discover" | "preview";
  url?: string;
  nodeIds?: string[];
  reservedDisplayNames?: string[];
  reservedSlugs?: string[];
}

const RESERVED_CAP = 500;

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
  if (!canEdit(caller)) return fail(req, "Only an editor or admin can import from Figma", 403);

  const parsed = body.url ? parseFigmaUrl(body.url) : null;
  if (!parsed) return fail(req, "Could not parse Figma URL");

  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);

  try {
    if (body.action === "discover") {
      const discovered = await discoverFigmaFile(parsed.fileKey, token);
      return json(req, discovered);
    }

    if (body.action === "preview") {
      const nodeIds = Array.isArray(body.nodeIds) ? body.nodeIds.filter(id => typeof id === "string") : [];
      if (nodeIds.length > 200) return fail(req, "Select at most 200 components at a time");
      const taken = await takenNames(req, body);
      if (taken instanceof Response) return taken;
      const components = await previewFigmaNodes(parsed.fileKey, nodeIds, taken, token);
      return json(req, { components });
    }

    return fail(req, `Unknown action: ${body.action ?? ""}`);
  } catch (error) {
    if (error instanceof FigmaRequestError) {
      return fail(req, error.message, error.status, figmaErrorHeaders(error.retryAfter));
    }
    throw error;
  }
});

async function takenNames(
  req: Request,
  body: Body,
): Promise<{ displayNames: string[]; slugs: string[] } | Response> {
  const { data, error } = await adminClient()
    .from("doc_components")
    .select("display_name, slug");

  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /doc_components/i.test(error.message);
    if (missing) return fail(req, "Apply the Figma import migration before previewing names.", 503);
    return fail(req, error.message, 500);
  }

  const rows = (data ?? []) as Array<{ display_name?: string; slug?: string }>;
  return {
    displayNames: [
      ...rows.map(row => row.display_name ?? "").filter(Boolean),
      ...strings(body.reservedDisplayNames),
    ],
    slugs: [
      ...rows.map(row => row.slug ?? "").filter(Boolean),
      ...strings(body.reservedSlugs),
    ],
  };
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, RESERVED_CAP);
}
