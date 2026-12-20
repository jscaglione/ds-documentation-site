import { describe, expect, it } from "vitest";
import {
  approvalDeniedMessage,
  authPermissions,
  callerCanEdit,
  callerIsAdmin,
  pendingApprovalCopy,
  privilegedAccess,
  roleGateDecision,
  approveRoleOrDefault,
  approvalActionError,
} from "./accountApproval";
import { editingRequested } from "./docEdits";
import { shouldShowAiAssistButton } from "../components/AiAssistPanel";
import { shouldAutoTriggerSetup } from "./workspaceSetup";

describe("authPermissions", () => {
  it("blocks pending and rejected accounts from edit, admin, and approval", () => {
    expect(authPermissions({ role: "admin", approval_status: "pending" })).toEqual({
      approvalStatus: "pending",
      isApproved: false,
      canEdit: false,
      isAdmin: false,
    });
    expect(authPermissions({ role: "editor", approval_status: "rejected" })).toEqual({
      approvalStatus: "rejected",
      isApproved: false,
      canEdit: false,
      isAdmin: false,
    });
    expect(authPermissions({ role: "viewer", approval_status: "pending" }).canEdit).toBe(false);
  });

  it("keeps approved admin, editor, and viewer access", () => {
    expect(authPermissions({ role: "admin", approval_status: "approved" })).toEqual({
      approvalStatus: "approved",
      isApproved: true,
      canEdit: true,
      isAdmin: true,
    });
    expect(authPermissions({ role: "editor", approval_status: "approved" })).toEqual({
      approvalStatus: "approved",
      isApproved: true,
      canEdit: true,
      isAdmin: false,
    });
    expect(authPermissions({ role: "viewer", approval_status: "approved" })).toEqual({
      approvalStatus: "approved",
      isApproved: true,
      canEdit: false,
      isAdmin: false,
    });
  });

  it("treats a missing approval column as approved so existing accounts are not locked out", () => {
    expect(authPermissions({ role: "admin" }).isAdmin).toBe(true);
    expect(authPermissions({ role: "editor" }).canEdit).toBe(true);
    expect(authPermissions({ role: "viewer" }).isApproved).toBe(true);
  });
});

describe("privileged Edge Function access", () => {
  it("returns 401 for an anonymous caller", () => {
    expect(privilegedAccess(null, "edit")).toMatchObject({ ok: false, status: 401 });
    expect(privilegedAccess(null, "admin")).toMatchObject({ ok: false, status: 401 });
  });

  it("returns 403 with a pending or rejected message", () => {
    expect(privilegedAccess({ role: "editor", approvalStatus: "pending" }, "edit")).toEqual({
      ok: false,
      status: 403,
      message: "Account pending administrator approval",
    });
    expect(privilegedAccess({ role: "admin", approvalStatus: "rejected" }, "admin")).toEqual({
      ok: false,
      status: 403,
      message: "Account access not approved",
    });
    expect(approvalDeniedMessage("pending")).toBe("Account pending administrator approval");
  });

  it("keeps approved editors and admins on their existing privileged paths", () => {
    expect(privilegedAccess({ role: "editor", approvalStatus: "approved" }, "edit")).toEqual({ ok: true });
    expect(privilegedAccess({ role: "admin", approvalStatus: "approved" }, "admin")).toEqual({ ok: true });
    expect(privilegedAccess({ role: "viewer", approvalStatus: "approved" }, "edit")).toEqual({
      ok: false,
      status: 403,
      message: "Editor access required",
    });
    expect(callerCanEdit({ role: "editor", approvalStatus: "approved" })).toBe(true);
    expect(callerIsAdmin({ role: "admin", approvalStatus: "approved" })).toBe(true);
    expect(callerCanEdit({ role: "editor", approvalStatus: "pending" })).toBe(false);
    expect(callerIsAdmin({ role: "admin", approvalStatus: "pending" })).toBe(false);
  });
});

describe("pending accounts cannot reach privileged UI", () => {
  it("refuses edit mode, AI Assist, and the setup wizard", () => {
    const pendingAdmin = authPermissions({ role: "admin", approval_status: "pending" });
    expect(editingRequested(pendingAdmin.canEdit, true)).toBe(false);
    expect(shouldShowAiAssistButton({
      isEditing: true,
      canEdit: pendingAdmin.canEdit,
      ready: true,
    })).toBe(false);
    expect(shouldAutoTriggerSetup({
      isAdmin: pendingAdmin.isAdmin,
      authLoading: false,
      docLoading: false,
      initialized: false,
      dismissedThisSession: false,
    })).toBe(false);
  });

  it("still lets an approved admin edit, generate, and open setup", () => {
    const admin = authPermissions({ role: "admin", approval_status: "approved" });
    expect(editingRequested(admin.canEdit, true)).toBe(true);
    expect(shouldShowAiAssistButton({ isEditing: true, canEdit: admin.canEdit, ready: true })).toBe(true);
    expect(shouldAutoTriggerSetup({
      isAdmin: admin.isAdmin,
      authLoading: false,
      docLoading: false,
      initialized: false,
      dismissedThisSession: false,
    })).toBe(true);
  });
});

describe("roleGateDecision", () => {
  const signedIn = {
    configured: true,
    loading: false,
    signedIn: true,
    allow: ["admin"] as const,
  };

  it("blocks pending and rejected admins from /admin", () => {
    expect(roleGateDecision({
      ...signedIn,
      isApproved: false,
      approvalStatus: "pending",
      role: "admin",
      allow: ["admin"],
    })).toBe("pending");
    expect(roleGateDecision({
      ...signedIn,
      isApproved: false,
      approvalStatus: "rejected",
      role: "admin",
      allow: ["admin"],
    })).toBe("rejected");
  });

  it("lets an approved admin through and still blocks an approved viewer", () => {
    expect(roleGateDecision({
      ...signedIn,
      isApproved: true,
      approvalStatus: "approved",
      role: "admin",
      allow: ["admin"],
    })).toBe("ok");
    expect(roleGateDecision({
      ...signedIn,
      isApproved: true,
      approvalStatus: "approved",
      role: "viewer",
      allow: ["admin"],
    })).toBe("forbidden");
  });
});

describe("admin approval actions", () => {
  it("defaults an approval role to viewer and surfaces action errors", () => {
    expect(approveRoleOrDefault(undefined)).toBe("viewer");
    expect(approveRoleOrDefault("editor")).toBe("editor");
    expect(approvalActionError(new Error("Cannot remove the last approved admin"))).toBe(
      "Cannot remove the last approved admin",
    );
    expect(approvalActionError("nope")).toBe("Something went wrong");
  });
});

describe("pendingApprovalCopy", () => {
  it("returns the pending and rejected notices", () => {
    expect(pendingApprovalCopy("pending")?.title).toBe("Pending admin approval");
    expect(pendingApprovalCopy("rejected")?.title).toBe("Account access not approved");
    expect(pendingApprovalCopy("approved")).toBeNull();
  });
});
