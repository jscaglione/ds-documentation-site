// Who is approved to edit, administer, or call a privileged Edge Function.
// An identical copy lives at supabase/functions/_shared/accountApproval.ts.

export type UserRole = "admin" | "editor" | "viewer";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ApprovalCaller {
  id?: string;
  role: UserRole;
  /** Missing means the approval migration has not been applied yet. */
  approvalStatus?: ApprovalStatus | null;
}

export const PENDING_APPROVAL_MESSAGE = "Account pending administrator approval";
export const REJECTED_APPROVAL_MESSAGE = "Account access not approved";

export function parseApprovalStatus(value: unknown): ApprovalStatus | null {
  if (value === "pending" || value === "approved" || value === "rejected") return value;
  return null;
}

/** Existing rows and a missing column count as approved so a deploy cannot lock the site. */
export function isApprovedStatus(status: ApprovalStatus | null | undefined): boolean {
  return status == null || status === "approved";
}

export function approvalDeniedMessage(status: ApprovalStatus | null | undefined): string {
  return status === "rejected" ? REJECTED_APPROVAL_MESSAGE : PENDING_APPROVAL_MESSAGE;
}

export function callerIsApproved(caller: ApprovalCaller | null | undefined): boolean {
  return Boolean(caller) && isApprovedStatus(caller?.approvalStatus);
}

export function callerCanEdit(caller: ApprovalCaller | null | undefined): boolean {
  if (!callerIsApproved(caller) || !caller) return false;
  return caller.role === "admin" || caller.role === "editor";
}

export function callerIsAdmin(caller: ApprovalCaller | null | undefined): boolean {
  return Boolean(caller) && callerIsApproved(caller) && caller?.role === "admin";
}

export type PrivilegedAccess =
  | { ok: true }
  | { ok: false; status: 401 | 403; message: string };

/**
 * Gate a privileged Edge Function. Anonymous callers are 401. Pending and
 * rejected accounts are 403 with a clear approval message. Role is checked
 * after approval.
 */
export function privilegedAccess(
  caller: ApprovalCaller | null,
  need: "edit" | "admin",
): PrivilegedAccess {
  if (!caller) {
    return {
      ok: false,
      status: 401,
      message: need === "admin" ? "Sign in to manage users." : "Sign in to continue.",
    };
  }
  if (!isApprovedStatus(caller.approvalStatus)) {
    return { ok: false, status: 403, message: approvalDeniedMessage(caller.approvalStatus) };
  }
  if (need === "admin" && caller.role !== "admin") {
    return { ok: false, status: 403, message: "Admin access required" };
  }
  if (need === "edit" && caller.role !== "admin" && caller.role !== "editor") {
    return { ok: false, status: 403, message: "Editor access required" };
  }
  return { ok: true };
}

export function authPermissions(profile: {
  role?: UserRole | null;
  approval_status?: ApprovalStatus | null;
} | null): {
  approvalStatus: ApprovalStatus | null;
  isApproved: boolean;
  canEdit: boolean;
  isAdmin: boolean;
} {
  if (!profile?.role) {
    return { approvalStatus: null, isApproved: false, canEdit: false, isAdmin: false };
  }
  const approvalStatus = parseApprovalStatus(profile.approval_status) ?? "approved";
  const isApproved = approvalStatus === "approved";
  return {
    approvalStatus,
    isApproved,
    canEdit: isApproved && (profile.role === "admin" || profile.role === "editor"),
    isAdmin: isApproved && profile.role === "admin",
  };
}

export type RoleGate =
  | "unconfigured"
  | "loading"
  | "signin"
  | "pending"
  | "rejected"
  | "forbidden"
  | "ok";

export function roleGateDecision(input: {
  configured: boolean;
  loading: boolean;
  signedIn: boolean;
  isApproved: boolean;
  approvalStatus: ApprovalStatus | null;
  role: UserRole | null;
  allow: UserRole[];
}): RoleGate {
  if (!input.configured) return "unconfigured";
  if (input.loading) return "loading";
  if (!input.signedIn) return "signin";
  if (!input.isApproved) return input.approvalStatus === "rejected" ? "rejected" : "pending";
  if (!input.role || !input.allow.includes(input.role)) return "forbidden";
  return "ok";
}

export function approveRoleOrDefault(role: UserRole | null | undefined): UserRole {
  return role === "admin" || role === "editor" || role === "viewer" ? role : "viewer";
}

export function approvalActionError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong";
}

export function pendingApprovalCopy(status: ApprovalStatus | null | undefined): {
  title: string;
  body: string;
} | null {
  if (status === "pending") {
    return {
      title: "Pending admin approval",
      body: "Your account is waiting for an administrator to approve it. You can still read the public documentation. Editing, Settings, AI Assist, and Figma Import stay unavailable until you are approved.",
    };
  }
  if (status === "rejected") {
    return {
      title: "Account access not approved",
      body: "An administrator did not approve this account. You can still read the public documentation. Editing, Settings, AI Assist, and Figma Import stay unavailable.",
    };
  }
  return null;
}
