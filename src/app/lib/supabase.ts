import { createClient, SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * False until `.env.local` is filled in. Everything that touches Supabase checks
 * this first so the site still renders (read-only, signed out) without a project.
 */
export const isSupabaseConfigured = Boolean(url && anonKey);

/**
 * `@supabase/auth-js` defaults to the implicit grant. Recovery and invite links
 * arrive as a URL hash (`#access_token=…&type=recovery`), and `detectSessionInUrl`
 * consumes that hash on load. Password reset still exchanges a `?code=` query
 * param when one is present, so a PKCE callback works if this is switched to `"pkce"`.
 */
export const supabaseAuthFlow = "implicit" as const;

export interface AuthCallbackSnapshot {
  /** Hash `type` (`recovery`, `invite`, `signup`, …) for an implicit-grant link. */
  type: string | null;
  /** PKCE authorization code, when the link used `?code=`. */
  code: string | null;
  error: string | null;
  errorDescription: string | null;
}

function readAuthCallback(): AuthCallbackSnapshot {
  if (typeof window === "undefined") {
    return { type: null, code: null, error: null, errorDescription: null };
  }
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return {
    type: hash.get("type"),
    code: query.get("code"),
    error: hash.get("error") || query.get("error"),
    errorDescription: hash.get("error_description") || query.get("error_description"),
  };
}

/**
 * Captured at module load, before GoTrueClient.initialize() strips the hash
 * or exchanges a code. Auth screens use it so a recovery landing is not
 * treated as an ordinary signed-in session.
 */
export const initialAuthCallback: AuthCallbackSnapshot = readAuthCallback();

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: supabaseAuthFlow,
      },
    })
  : null;

export type UserRole = "admin" | "editor" | "viewer";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface Profile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  created_at: string;
  approval_status: ApprovalStatus;
  approved_at?: string | null;
  approved_by?: string | null;
}
