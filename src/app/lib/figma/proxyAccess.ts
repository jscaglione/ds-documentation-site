// Who may call figma-proxy. Public pages never reach this: they render stored
// thumbnails. An identical copy lives at supabase/functions/_shared/proxyAccess.ts.

export interface ProxyCaller {
  role: "admin" | "editor" | "viewer";
  approvalStatus?: "pending" | "approved" | "rejected" | null;
}

export type ProxyAccess =
  | { ok: true }
  | { ok: false; status: 401 | 403; message: string };

function approvalDeniedMessage(status: ProxyCaller["approvalStatus"]): string {
  return status === "rejected"
    ? "Account access not approved"
    : "Account pending administrator approval";
}

/** Editors and admins only, and only after the account is approved. Anonymous callers are 401. Viewers, pending, and rejected accounts are 403. */
export function proxyAccess(caller: ProxyCaller | null): ProxyAccess {
  if (!caller) {
    return { ok: false, status: 401, message: "Sign in to use Figma." };
  }
  if (caller.approvalStatus != null && caller.approvalStatus !== "approved") {
    return { ok: false, status: 403, message: approvalDeniedMessage(caller.approvalStatus) };
  }
  if (caller.role !== "admin" && caller.role !== "editor") {
    return { ok: false, status: 403, message: "Only an editor or admin can call Figma." };
  }
  return { ok: true };
}
