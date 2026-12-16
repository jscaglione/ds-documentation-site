// Who may call figma-proxy. Public pages never reach this: they render stored
// thumbnails. An identical copy lives at supabase/functions/_shared/proxyAccess.ts.

export interface ProxyCaller {
  role: "admin" | "editor" | "viewer";
}

export type ProxyAccess =
  | { ok: true }
  | { ok: false; status: 401 | 403; message: string };

/** Editors and admins only. Anonymous callers are 401. Viewers are 403. */
export function proxyAccess(caller: ProxyCaller | null): ProxyAccess {
  if (!caller) {
    return { ok: false, status: 401, message: "Sign in to use Figma." };
  }
  if (caller.role !== "admin" && caller.role !== "editor") {
    return { ok: false, status: 403, message: "Only an editor or admin can call Figma." };
  }
  return { ok: true };
}
