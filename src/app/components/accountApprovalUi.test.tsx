import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AuthContext } from "../contexts/AuthContext";
import { AccountApprovalBanner } from "./AccountApprovalBanner";
import { PendingApprovalsPanel, pendingApprovalUsers } from "./PendingApprovalsPanel";
import type { Profile } from "../lib/supabase";

const pendingUser: Profile = {
  id: "pending-1",
  email: "new@example.com",
  name: "New Person",
  role: "viewer",
  created_at: "2026-12-20T00:00:00Z",
  approval_status: "pending",
};

function renderWithAuth(node: ReactElement, auth: Record<string, unknown>) {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null,
      createElement(AuthContext.Provider, { value: auth as never }, node),
    ),
  );
}

describe("pending and rejected account UI", () => {
  it("renders the pending approval notice with Sign out", () => {
    const html = renderWithAuth(createElement(AccountApprovalBanner), {
      session: { user: { id: "pending-1" } },
      approvalStatus: "pending",
      isApproved: false,
      loading: false,
      signOut: async () => {},
    });
    expect(html).toContain("Pending admin approval");
    expect(html).toContain("waiting for an administrator");
    expect(html).toContain("Sign out");
  });

  it("renders the rejected notice with Sign out", () => {
    const html = renderWithAuth(createElement(AccountApprovalBanner), {
      session: { user: { id: "rejected-1" } },
      approvalStatus: "rejected",
      isApproved: false,
      loading: false,
      signOut: async () => {},
    });
    expect(html).toContain("Account access not approved");
    expect(html).toContain("Sign out");
  });

  it("hides the notice for an approved account", () => {
    const html = renderWithAuth(createElement(AccountApprovalBanner), {
      session: { user: { id: "admin-1" } },
      approvalStatus: "approved",
      isApproved: true,
      loading: false,
      signOut: async () => {},
    });
    expect(html).toBe("");
  });

  it("keeps the pending notice copy available for the admin gate", () => {
    const html = renderWithAuth(createElement(AccountApprovalBanner), {
      session: { user: { id: "pending-admin" } },
      approvalStatus: "pending",
      isApproved: false,
      loading: false,
      signOut: async () => {},
    });
    expect(html).toContain("Pending admin approval");
    expect(html).toContain("Sign out");
  });
});

describe("admin approval actions", () => {
  it("lists pending accounts with Approve and Reject", () => {
    expect(pendingApprovalUsers([
      pendingUser,
      { ...pendingUser, id: "ok", approval_status: "approved" },
    ])).toEqual([pendingUser]);

    const html = renderToStaticMarkup(
      createElement(PendingApprovalsPanel, {
        users: [pendingUser],
        busy: false,
        onApprove: () => {},
        onReject: () => {},
      }),
    );
    expect(html).toContain("Pending approval");
    expect(html).toContain("new@example.com");
    expect(html).toContain("Approve");
    expect(html).toContain("Reject");
    expect(html).toContain("Viewer");
  });

  it("hides the pending panel when nobody is waiting", () => {
    const html = renderToStaticMarkup(
      createElement(PendingApprovalsPanel, {
        users: [{ ...pendingUser, approval_status: "approved" }],
        busy: false,
        onApprove: () => {},
        onReject: () => {},
      }),
    );
    expect(html).toBe("");
  });
});
