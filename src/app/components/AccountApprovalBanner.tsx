import { Clock, ShieldAlert } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { pendingApprovalCopy } from "../lib/accountApproval";

/**
 * Shown to a signed-in account that is still pending or has been rejected.
 * Public documentation stays readable; privileged actions stay hidden.
 */
export function AccountApprovalBanner() {
  const { session, approvalStatus, isApproved, signOut, loading } = useAuth();
  if (loading || !session || isApproved) return null;

  const copy = pendingApprovalCopy(approvalStatus);
  if (!copy) return null;

  const rejected = approvalStatus === "rejected";
  const Icon = rejected ? ShieldAlert : Clock;

  return (
    <div
      role="status"
      aria-live="polite"
      className="px-4 py-3"
      style={{
        background: rejected ? "var(--danger-muted)" : "var(--warning-muted)",
        borderBottom: `1px solid ${rejected ? "var(--danger-foreground)" : "var(--warning-foreground)"}`,
      }}
    >
      <div className="max-w-5xl mx-auto flex items-start gap-3">
        <Icon
          size={16}
          aria-hidden="true"
          style={{
            color: rejected ? "var(--danger-foreground)" : "var(--warning-foreground)",
            flexShrink: 0,
            marginTop: "2px",
          }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.875rem",
              fontWeight: 600,
              color: rejected ? "var(--danger-foreground)" : "var(--warning-foreground)",
              margin: 0,
            }}
          >
            {copy.title}
          </p>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.8125rem",
              color: "var(--foreground)",
              margin: "4px 0 0",
              lineHeight: 1.5,
            }}
          >
            {copy.body}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.75rem",
            fontWeight: 600,
            color: "var(--foreground)",
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "6px 10px",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
