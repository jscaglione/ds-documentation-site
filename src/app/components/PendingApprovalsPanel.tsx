import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Profile, UserRole } from "../lib/supabase";

const ROLE_OPTIONS: UserRole[] = ["viewer", "editor", "admin"];

export function pendingApprovalUsers(users: Profile[]): Profile[] {
  return users.filter(user => user.approval_status === "pending");
}

export function rejectedApprovalUsers(users: Profile[]): Profile[] {
  return users.filter(user => user.approval_status === "rejected");
}

export function PendingApprovalsPanel({
  users,
  busy,
  onApprove,
  onReject,
}: {
  users: Profile[];
  busy: boolean;
  onApprove: (id: string, role: UserRole) => void;
  onReject: (id: string) => void;
}) {
  const pending = pendingApprovalUsers(users);
  const [roles, setRoles] = useState<Record<string, UserRole>>({});

  if (pending.length === 0) return null;

  return (
    <section
      className="mb-6"
      aria-labelledby="pending-approvals-heading"
      style={{
        border: "1px solid var(--warning-foreground)",
        borderRadius: "var(--radius)",
        background: "var(--warning-muted)",
        overflow: "hidden",
        opacity: busy ? 0.6 : 1,
      }}
    >
      <div className="px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <h2
          id="pending-approvals-heading"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.875rem",
            fontWeight: 700,
            color: "var(--warning-foreground)",
            margin: 0,
          }}
        >
          Pending approval
        </h2>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--foreground)",
            margin: "4px 0 0",
            lineHeight: 1.5,
          }}
        >
          {pending.length} account{pending.length === 1 ? "" : "s"} waiting for an administrator.
          Approve with a role, or reject access.
        </p>
      </div>

      {pending.map((user, index) => {
        const role = roles[user.id] ?? "viewer";
        return (
          <div
            key={user.id}
            className="flex flex-wrap items-center gap-3 px-4 py-3"
            style={{
              background: "var(--card)",
              borderBottom: index < pending.length - 1 ? "1px solid var(--border)" : "none",
            }}
          >
            <div style={{ flex: 1, minWidth: "12rem" }}>
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: 500, color: "var(--foreground)", margin: 0 }}>
                {user.name || user.email}
              </p>
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", margin: 0 }}>
                {user.email}
              </p>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
                Role
              </span>
              <select
                value={role}
                aria-label={`Role for ${user.email}`}
                onChange={e => setRoles(current => ({ ...current, [user.id]: e.target.value as UserRole }))}
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.8125rem",
                  padding: "5px 8px",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  background: "var(--input-background)",
                  color: "var(--foreground)",
                }}
              >
                {ROLE_OPTIONS.map(option => (
                  <option key={option} value={option}>
                    {option === "admin" ? "Admin" : option === "editor" ? "Editor" : "Viewer"}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => onApprove(user.id, role)}
              disabled={busy}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontFamily: "var(--font-sans)",
                fontSize: "0.75rem",
                fontWeight: 600,
                color: "var(--success-foreground)",
                background: "var(--success-muted)",
                border: "none",
                borderRadius: "var(--radius)",
                padding: "6px 10px",
                cursor: busy ? "default" : "pointer",
              }}
            >
              <Check size={13} /> Approve
            </button>
            <button
              type="button"
              onClick={() => onReject(user.id)}
              disabled={busy}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontFamily: "var(--font-sans)",
                fontSize: "0.75rem",
                fontWeight: 600,
                color: "var(--danger-foreground)",
                background: "var(--danger-muted)",
                border: "none",
                borderRadius: "var(--radius)",
                padding: "6px 10px",
                cursor: busy ? "default" : "pointer",
              }}
            >
              <X size={13} /> Reject
            </button>
          </div>
        );
      })}
    </section>
  );
}
