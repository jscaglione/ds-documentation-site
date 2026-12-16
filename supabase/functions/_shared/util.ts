// Shared helpers for the DS Docs Edge Functions.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { accessControlAllowOrigin } from "./cors.ts";
import { vaultSecretFunctionMissing } from "./vaultSecret.ts";

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "*")
  .split(",")
  .map(o => o.trim())
  .filter(Boolean);

export function corsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const allow = accessControlAllowOrigin(req.url, req.headers.get("origin"), ALLOWED_ORIGINS);
  // Figma functions omit the header for any other origin. They never use "*".
  if (allow) headers["Access-Control-Allow-Origin"] = allow;
  return headers;
}

export function json(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "content-type": "application/json", ...extraHeaders },
  });
}

export function fail(
  req: Request,
  message: string,
  status = 400,
  extraHeaders?: Record<string, string>,
): Response {
  return json(req, { error: message }, status, extraHeaders);
}

/** Service-role client — bypasses RLS. Only ever used inside Edge Functions. */
export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

export type Caller = { id: string; role: "admin" | "editor" | "viewer" } | null;

/**
 * Resolve the signed-in user from the request's Authorization header.
 * Returns null for anonymous callers (the anon key alone is not a user).
 */
export async function getCaller(req: Request): Promise<Caller> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;

  const token = authHeader.replace(/^Bearer\s+/i, "");
  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;

  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  if (!profile) return null;
  return { id: data.user.id, role: profile.role };
}

export function canEdit(caller: Caller): boolean {
  return caller?.role === "admin" || caller?.role === "editor";
}

/**
 * Read a stored third-party key. Returns "" when the service is not configured.
 * The Figma token is in Vault. Other services still use service_credentials.secret.
 * Until the Vault migration is applied, a missing get_service_secret falls back
 * to that column so a function deploy does not drop the token.
 */
export async function getSecret(service: string): Promise<string> {
  if (service === "figma") {
    const { data, error } = await adminClient().rpc("get_service_secret", {
      service_name: "figma",
    });
    if (!error) return typeof data === "string" ? data : "";
    if (!vaultSecretFunctionMissing(error)) {
      console.error("get_service_secret failed");
      return "";
    }
  }

  const { data } = await adminClient()
    .from("service_credentials")
    .select("secret")
    .eq("service", service)
    .single();
  return data?.secret ?? "";
}
