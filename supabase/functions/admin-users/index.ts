// Invite, delete, list, approve, and reject auth users. Invite and delete need
// the service-role key (the browser's anon key cannot touch auth.admin), so
// they live here rather than in the client. Role/name changes stay on the
// client under RLS. Approve and reject also live here so last-admin lockout
// is checked with the service role.

import {
  privilegedAccess,
  type ApprovalStatus,
} from "../_shared/accountApproval.ts";
import { adminClient, corsHeaders, fail, getCaller, json } from "../_shared/util.ts";

interface Body {
  action: "invite" | "delete" | "list" | "approve" | "reject";
  email?: string;
  name?: string;
  role?: "admin" | "editor" | "viewer";
  id?: string;
  /** Where the invited user lands after accepting. */
  redirectTo?: string;
}

const PROFILE_COLUMNS =
  "id, email, name, role, created_at, approval_status, approved_at, approved_by";

async function approvedAdminCount(admin: ReturnType<typeof adminClient>): Promise<number> {
  const { count, error } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("approval_status", "approved");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function loadProfile(
  admin: ReturnType<typeof adminClient>,
  id: string,
) {
  const { data, error } = await admin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function wouldRemoveLastApprovedAdmin(
  target: { id: string; role: string; approval_status: string | null },
  remainingApprovedAdmins: number,
  nextRole: string,
  nextStatus: ApprovalStatus,
): boolean {
  const currentlyLast =
    target.role === "admin" &&
    (target.approval_status == null || target.approval_status === "approved") &&
    remainingApprovedAdmins <= 1;
  if (!currentlyLast) return false;
  return nextRole !== "admin" || nextStatus !== "approved";
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, "Use POST", 405);

  const caller = await getCaller(req);
  const access = privilegedAccess(caller, "admin");
  if (!access.ok) return fail(req, access.message, access.status);

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return fail(req, "Invalid JSON body");
  }

  const admin = adminClient();

  if (body.action === "list") {
    const { data, error } = await admin
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .order("created_at", { ascending: true });
    if (error) return fail(req, error.message, 400);
    return json(req, { users: data ?? [] });
  }

  if (body.action === "invite") {
    if (!body.email) return fail(req, "email is required");

    const { data, error } = await admin.auth.admin.inviteUserByEmail(body.email, {
      data: { name: body.name ?? "" },
      redirectTo: body.redirectTo,
    });
    if (error) return fail(req, error.message, 400);

    // handle_new_user() has already created the profile as a pending viewer.
    // An invite is an administrator grant, so approve the account and apply
    // the requested role and name.
    const { error: profileError } = await admin
      .from("profiles")
      .update({
        name: body.name ?? "",
        role: body.role ?? "viewer",
        approval_status: "approved",
        approved_at: new Date().toISOString(),
        approved_by: caller!.id,
      })
      .eq("id", data.user.id);
    if (profileError) return fail(req, profileError.message, 400);

    return json(req, { id: data.user.id });
  }

  if (body.action === "approve") {
    if (!body.id) return fail(req, "id is required");
    const role = body.role ?? "viewer";
    if (role !== "admin" && role !== "editor" && role !== "viewer") {
      return fail(req, "role must be admin, editor, or viewer");
    }

    let target;
    try {
      target = await loadProfile(admin, body.id);
    } catch (e) {
      return fail(req, e instanceof Error ? e.message : "Could not load the account", 400);
    }
    if (!target) return fail(req, "Account not found", 404);

    const { error } = await admin
      .from("profiles")
      .update({
        role,
        approval_status: "approved",
        approved_at: new Date().toISOString(),
        approved_by: caller!.id,
      })
      .eq("id", body.id);
    if (error) return fail(req, error.message, 400);
    return json(req, { ok: true, id: body.id, role, approval_status: "approved" });
  }

  if (body.action === "reject") {
    if (!body.id) return fail(req, "id is required");
    if (body.id === caller!.id) {
      return fail(req, "You cannot reject your own account", 400);
    }

    let target;
    try {
      target = await loadProfile(admin, body.id);
    } catch (e) {
      return fail(req, e instanceof Error ? e.message : "Could not load the account", 400);
    }
    if (!target) return fail(req, "Account not found", 404);

    let remaining = 0;
    try {
      remaining = await approvedAdminCount(admin);
    } catch (e) {
      return fail(req, e instanceof Error ? e.message : "Could not check administrators", 400);
    }
    if (wouldRemoveLastApprovedAdmin(target, remaining, target.role, "rejected")) {
      return fail(req, "Cannot remove the last approved admin", 400);
    }

    const { error } = await admin
      .from("profiles")
      .update({
        approval_status: "rejected",
        approved_at: null,
        approved_by: null,
      })
      .eq("id", body.id);
    if (error) return fail(req, error.message, 400);
    return json(req, { ok: true, id: body.id, approval_status: "rejected" });
  }

  if (body.action === "delete") {
    if (!body.id) return fail(req, "id is required");
    if (body.id === caller!.id) return fail(req, "You cannot delete your own account", 400);

    let target;
    try {
      target = await loadProfile(admin, body.id);
    } catch (e) {
      return fail(req, e instanceof Error ? e.message : "Could not load the account", 400);
    }
    if (target) {
      let remaining = 0;
      try {
        remaining = await approvedAdminCount(admin);
      } catch (e) {
        return fail(req, e instanceof Error ? e.message : "Could not check administrators", 400);
      }
      if (wouldRemoveLastApprovedAdmin(target, remaining, "viewer", "rejected")) {
        return fail(req, "Cannot remove the last approved admin", 400);
      }
    }

    // Deleting the auth user cascades to profiles via the FK.
    const { error } = await admin.auth.admin.deleteUser(body.id);
    if (error) return fail(req, error.message, 400);
    return json(req, { ok: true });
  }

  return fail(req, `Unknown action: ${body.action}`);
});
