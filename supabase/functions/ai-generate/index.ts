// Generates documentation prose with the admin-selected primary provider.
// API keys stay server-side. Editors and admins only.

import {
  buildDocumentationPrompt,
  generateDocumentationCopy,
  requestHasContext,
  type GenerateDocRequest,
} from "../_shared/aiGenerate.ts";
import { AI_SETTING_KEYS, parseAiAssistSettings, primaryModel } from "../_shared/aiSettings.ts";
import { privilegedAccess } from "../_shared/accountApproval.ts";
import { adminClient, corsHeaders, fail, getCaller, getSecret, json } from "../_shared/util.ts";

interface Body extends GenerateDocRequest {
  action?: string;
}

async function readSettings() {
  const { data } = await adminClient()
    .from("site_settings")
    .select("key, value")
    .in("key", [...AI_SETTING_KEYS]);
  const rows: Record<string, string | null> = {};
  for (const row of data ?? []) {
    rows[row.key as string] = typeof row.value === "string" ? row.value : null;
  }
  return parseAiAssistSettings(rows);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, "Use POST", 405);

  const caller = await getCaller(req);
  const access = privilegedAccess(caller, "edit");
  if (!access.ok) {
    if (access.status === 401) return fail(req, "Sign in to generate documentation.", 401);
    return fail(req, access.message, access.status);
  }

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return fail(req, "Invalid JSON body");
  }

  const settings = await readSettings();
  const provider = settings.primaryProvider;
  const model = primaryModel(settings);
  const apiKey = await getSecret(provider);
  const configured = apiKey.length > 0;

  if (body.action === "status") {
    return json(req, {
      enabled: settings.enabled,
      provider,
      model,
      configured,
      ready: settings.enabled && configured,
    });
  }

  if (!settings.enabled) {
    return json(req, { error: "ai-disabled" }, 503);
  }
  if (!configured) {
    return json(req, { error: "no-key" }, 503);
  }
  if (!requestHasContext(body)) {
    return fail(req, "pageTitle or nodeName is required");
  }

  try {
    const copy = await generateDocumentationCopy(provider, {
      apiKey,
      model,
      prompt: buildDocumentationPrompt(body),
    });
    return json(req, {
      overview: copy.overview,
      usageGuidelines: copy.usageGuidelines,
      accessibilityNotes: copy.accessibilityNotes,
      guidelines: copy.usageGuidelines,
      provider,
      model,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Documentation generation failed";
    const status = (e as { status?: number })?.status ?? 502;
    return fail(req, message, status >= 400 && status < 600 ? status : 502);
  }
});
