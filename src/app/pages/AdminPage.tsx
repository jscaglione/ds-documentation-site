import { useState, useRef, useEffect, useCallback } from "react";
import { Link } from "react-router";
import {
  Users, Key, ChevronRight, Plus, Pencil, Trash2,
  Check, X, Shield, RefreshCw, Loader2, Sun, Compass,
} from "lucide-react";
import { ThemeControl } from "../components/ThemeControl";
import { useSetupWizard } from "../components/SetupWizardHost";
import {
  listProfiles, updateProfile, inviteUser, deleteUser, approveUser, rejectUser,
  listCredentials, setCredential, revokeCredential, createCredential, deleteCredential,
  isBuiltinService, CredentialStatus, figmaTestToken,
} from "../lib/api";
import { Profile, UserRole, ApprovalStatus } from "../lib/supabase";
import { PendingApprovalsPanel } from "../components/PendingApprovalsPanel";
import { approvalActionError, approveRoleOrDefault } from "../lib/accountApproval";
import { useAuth } from "../contexts/AuthContext";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import { isHttpStorybookUrl, normalizeStorybookUrl } from "../lib/storybook";
import { AiAssistAdminSection } from "../components/AiAssistAdminSection";
import { NavigationAdminTab } from "../components/NavigationAdminTab";
import { BrandingSettingsCard } from "../components/BrandingSettingsCard";

// ─── Constants ─────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<UserRole, { label: string; bg: string; fg: string }> = {
  admin:  { label: "Admin",  bg: "color-mix(in srgb,var(--primary) 10%,transparent)", fg: "var(--primary)" },
  editor: { label: "Editor", bg: "var(--warning-muted)", fg: "var(--warning-foreground)" },
  viewer: { label: "Viewer", bg: "var(--muted)", fg: "var(--muted-foreground)" },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function maskKey(last4: string): string {
  return last4 ? "•".repeat(16) + last4 : "•".repeat(16);
}

function initials(name: string): string {
  return name.split(" ").map(w => w[0] ?? "").join("").slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ["#2B3FE7","#059669","#D97706","#7C3AED","#DB2777","#0284C7","#DC2626"];
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return palette[Math.abs(hash) % palette.length];
}

// ─── Shared bits ──────────────────────────────────────────────────────────────

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      className="flex items-start gap-3 p-3 mb-4"
      style={{ background: "var(--danger-muted)", border: "1px solid var(--danger-foreground)", borderRadius: "var(--radius)" }}
    >
      <p style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--danger-foreground)", margin: 0, lineHeight: 1.5 }}>
        {message}
      </p>
      <button
        onClick={onDismiss}
        style={{ background: "none", border: "none", cursor: "pointer", color: "var(--danger-foreground)", padding: 0, lineHeight: 0 }}
      >
        <X size={13} />
      </button>
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <Loader2 size={18} className="animate-spin" style={{ color: "var(--muted-foreground)" }} />
    </div>
  );
}

// ─── User Avatar ──────────────────────────────────────────────────────────────

function UserAvatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <div
      style={{
        width: size, height: size, borderRadius: "50%",
        background: avatarColor(name),
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <span style={{ fontFamily: "var(--font-sans)", fontSize: size * 0.34, fontWeight: 600, color: "#fff", letterSpacing: "-0.01em" }}>
        {initials(name)}
      </span>
    </div>
  );
}

// ─── Role Badge ────────────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: UserRole }) {
  const c = ROLE_CONFIG[role];
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", padding: "2px 7px", borderRadius: "99px", background: c.bg, color: c.fg, flexShrink: 0 }}>
      {c.label}
    </span>
  );
}

const APPROVAL_CONFIG: Record<ApprovalStatus, { label: string; bg: string; fg: string }> = {
  pending:  { label: "Pending",  bg: "var(--warning-muted)", fg: "var(--warning-foreground)" },
  approved: { label: "Approved", bg: "var(--success-muted)", fg: "var(--success-foreground)" },
  rejected: { label: "Rejected", bg: "var(--danger-muted)", fg: "var(--danger-foreground)" },
};

function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const c = APPROVAL_CONFIG[status] ?? APPROVAL_CONFIG.approved;
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", padding: "2px 7px", borderRadius: "99px", background: c.bg, color: c.fg, flexShrink: 0 }}>
      {c.label}
    </span>
  );
}

// ─── Users Tab ────────────────────────────────────────────────────────────────

function UsersTab() {
  const { profile: me } = useAuth();
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ApprovalStatus>("all");
  const [approveRole, setApproveRole] = useState<Record<string, UserRole>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ name?: string; role?: UserRole }>({});
  const [adding, setAdding] = useState(false);
  const [newDraft, setNewDraft] = useState({ name: "", email: "", role: "viewer" as UserRole });
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const addNameRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setUsers(await listProfiles());
    } catch (e) {
      setError(approvalActionError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const filtered = users.filter(u => {
    const matchesSearch =
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || u.approval_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  /** Run a mutation, surface its error, and refresh from the server. */
  async function mutate(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
      return true;
    } catch (e) {
      setError(approvalActionError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startEdit(user: Profile) {
    setEditingId(user.id);
    setEditDraft({ name: user.name, role: user.role });
  }

  async function commitEdit(id: string) {
    if (await mutate(() => updateProfile(id, editDraft))) setEditingId(null);
  }

  async function removeUser(id: string) {
    if (await mutate(() => deleteUser(id))) setDeleteConfirmId(null);
  }

  async function approve(id: string, role: UserRole) {
    await mutate(() => approveUser({ id, role }));
  }

  async function reject(id: string) {
    await mutate(() => rejectUser(id));
  }

  async function addUser() {
    if (!newDraft.email.trim()) return;
    const ok = await mutate(() => inviteUser({
      email: newDraft.email.trim(),
      name: newDraft.name.trim(),
      role: newDraft.role,
    }));
    if (ok) {
      setNewDraft({ name: "", email: "", role: "viewer" });
      setAdding(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    fontFamily: "var(--font-sans)", fontSize: "0.8125rem", padding: "5px 8px",
    border: "1px solid var(--border)", borderRadius: "var(--radius)",
    background: "var(--input-background)", color: "var(--foreground)", outline: "none", width: "100%",
  };

  if (loading) return <Spinner />;

  return (
    <div>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <PendingApprovalsPanel
        users={users}
        busy={busy}
        onApprove={(id, role) => void approve(id, role)}
        onReject={id => void reject(id)}
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-5">
        <div
          className="flex items-center gap-2 flex-1 max-w-xs px-3 h-9"
          style={{ background: "var(--input-background)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--muted-foreground)", flexShrink: 0 }}>
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="text" placeholder="Search users…" value={search} onChange={e => setSearch(e.target.value)}
            style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "0.8125rem", background: "none", border: "none", outline: "none", color: "var(--foreground)" }}
          />
        </div>
        <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)" }}>
          {users.length} user{users.length !== 1 ? "s" : ""}
        </div>
        <select
          value={statusFilter}
          aria-label="Filter users by approval status"
          onChange={e => setStatusFilter(e.target.value as "all" | ApprovalStatus)}
          style={{ ...{
            fontFamily: "var(--font-sans)", fontSize: "0.8125rem", padding: "5px 8px",
            border: "1px solid var(--border)", borderRadius: "var(--radius)",
            background: "var(--input-background)", color: "var(--foreground)", outline: "none",
          }, height: "36px" }}
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <button
          onClick={() => { setAdding(true); setTimeout(() => addNameRef.current?.focus(), 50); }}
          className="flex items-center gap-1.5 px-3 h-9"
          style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--primary-foreground)", background: "var(--primary)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", flexShrink: 0 }}
          onMouseEnter={e => (e.currentTarget.style.background = "var(--primary-hover)")}
          onMouseLeave={e => (e.currentTarget.style.background = "var(--primary)")}
        >
          <Plus size={14} /> Invite user
        </button>
      </div>

      {/* Table */}
      <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", opacity: busy ? 0.6 : 1, transition: "opacity 0.1s" }}>
        {/* Header */}
        <div
          className="grid gap-4 px-4 py-2.5"
          style={{ gridTemplateColumns: "1fr 1fr 110px 100px 120px", background: "var(--muted)", borderBottom: "1px solid var(--border)" }}
        >
          {["User", "Email", "Role", "Status", ""].map(h => (
            <span key={h} style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--muted-foreground)" }}>
              {h}
            </span>
          ))}
        </div>

        {/* Rows */}
        {filtered.length === 0 && !adding && (
          <div className="flex flex-col items-center gap-2 py-12">
            <Users size={24} style={{ color: "var(--muted-foreground)", opacity: 0.4 }} />
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--muted-foreground)", margin: 0 }}>
              {search ? "No users match that search" : "No users yet"}
            </p>
          </div>
        )}

        {filtered.map((user, i) => {
          const isEditing = editingId === user.id;
          const isDeleteConfirm = deleteConfirmId === user.id;
          const isSelf = user.id === me?.id;
          return (
            <div
              key={user.id}
              className="grid gap-4 px-4 py-3 items-center"
              style={{
                gridTemplateColumns: "1fr 1fr 110px 100px 120px",
                borderBottom: i < filtered.length - 1 || adding ? "1px solid var(--border)" : "none",
                background: isEditing ? "color-mix(in srgb,var(--primary) 2%,var(--card))" : "var(--card)",
                transition: "background 0.1s",
              }}
            >
              {/* Name */}
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar name={isEditing && editDraft.name ? editDraft.name : user.name || user.email} />
                {isEditing ? (
                  <input
                    value={editDraft.name ?? ""}
                    onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))}
                    style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                  />
                ) : (
                  <div className="min-w-0">
                    <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: 500, color: "var(--foreground)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {user.name || "—"}{isSelf && " (you)"}
                    </p>
                    <p style={{ fontFamily: "var(--font-mono)", fontSize: "0.6875rem", color: "var(--muted-foreground)", margin: 0 }}>
                      Since {user.created_at.slice(0, 10)}
                    </p>
                  </div>
                )}
              </div>

              {/* Email — the auth identity, so it is never editable here */}
              <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {user.email}
              </span>

              {/* Role */}
              {isEditing ? (
                <select
                  value={editDraft.role ?? user.role}
                  onChange={e => setEditDraft(d => ({ ...d, role: e.target.value as UserRole }))}
                  style={{ ...inputStyle, paddingRight: "8px" }}
                >
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
              ) : (
                <RoleBadge role={user.role} />
              )}

              <ApprovalBadge status={user.approval_status ?? "approved"} />

              {/* Actions */}
              <div className="flex items-center gap-1 justify-end">
                {isEditing ? (
                  <>
                    <button
                      onClick={() => void commitEdit(user.id)}
                      title="Save"
                      style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--success-muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--success-foreground)" }}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      title="Cancel"
                      style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)" }}
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : isDeleteConfirm ? (
                  <>
                    <button
                      onClick={() => void removeUser(user.id)}
                      style={{ padding: "3px 8px", fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, color: "var(--destructive-foreground)", background: "var(--destructive)", border: "none", borderRadius: "var(--radius)", cursor: "pointer" }}
                    >
                      Delete
                    </button>
                    <button
                      onClick={() => setDeleteConfirmId(null)}
                      style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)" }}
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    {user.approval_status === "rejected" && (
                      <button
                        onClick={() => void approve(user.id, approveRoleOrDefault(approveRole[user.id] ?? user.role))}
                        title="Approve"
                        style={{ padding: "3px 8px", fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 600, color: "var(--success-foreground)", background: "var(--success-muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer" }}
                      >
                        Approve
                      </button>
                    )}
                    <button
                      onClick={() => startEdit(user)}
                      title="Edit"
                      style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)", transition: "all 0.1s" }}
                      onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.background = "var(--muted)"; el.style.color = "var(--foreground)"; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.background = "none"; el.style.color = "var(--muted-foreground)"; }}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      onClick={() => setDeleteConfirmId(user.id)}
                      disabled={isSelf}
                      title={isSelf ? "You cannot delete your own account" : "Delete"}
                      style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: isSelf ? "default" : "pointer", color: "var(--muted-foreground)", opacity: isSelf ? 0.4 : 1, transition: "all 0.1s" }}
                      onMouseEnter={e => { if (isSelf) return; const el = e.currentTarget as HTMLElement; el.style.background = "var(--danger-muted)"; el.style.borderColor = "var(--destructive)"; el.style.color = "var(--destructive)"; }}
                      onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.background = "none"; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-foreground)"; }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Invite user inline row */}
        {adding && (
          <div
            className="grid gap-4 px-4 py-3 items-center"
            style={{ gridTemplateColumns: "1fr 1fr 110px 100px 120px", background: "color-mix(in srgb,var(--primary) 3%,var(--card))", borderTop: "1px solid var(--border)" }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar name={newDraft.name || "New User"} />
              <input
                ref={addNameRef}
                value={newDraft.name}
                onChange={e => setNewDraft(d => ({ ...d, name: e.target.value }))}
                placeholder="Full name"
                onKeyDown={e => { if (e.key === "Enter") void addUser(); if (e.key === "Escape") { setAdding(false); } }}
                style={{ ...inputStyle, flex: 1, minWidth: 0 }}
              />
            </div>
            <input
              value={newDraft.email}
              onChange={e => setNewDraft(d => ({ ...d, email: e.target.value }))}
              placeholder="email@company.com"
              type="email"
              onKeyDown={e => { if (e.key === "Enter") void addUser(); if (e.key === "Escape") setAdding(false); }}
              style={{ ...inputStyle }}
            />
            <select
              value={newDraft.role}
              onChange={e => setNewDraft(d => ({ ...d, role: e.target.value as UserRole }))}
              style={{ ...inputStyle }}
            >
              <option value="admin">Admin</option>
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <span />
            <div className="flex items-center gap-1 justify-end">
              <button
                onClick={() => void addUser()}
                disabled={!newDraft.email.trim() || busy}
                title="Send invitation"
                style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: newDraft.email ? "var(--success-muted)" : "var(--muted)", border: "none", borderRadius: "var(--radius)", cursor: newDraft.email ? "pointer" : "default", color: newDraft.email ? "var(--success-foreground)" : "var(--muted-foreground)" }}
              >
                <Check size={13} />
              </button>
              <button
                onClick={() => { setAdding(false); setNewDraft({ name: "", email: "", role: "viewer" }); }}
                title="Cancel"
                style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)" }}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", margin: "10px 0 0" }}>
        Inviting a user emails them a link to set a password and approves the account. People who
        sign up themselves start as pending viewers until an administrator approves them.
      </p>

      {/* Role legend */}
      <div className="flex items-center gap-4 mt-4">
        <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", color: "var(--muted-foreground)" }}>Roles:</span>
        {(Object.entries(ROLE_CONFIG) as [UserRole, typeof ROLE_CONFIG[UserRole]][]).map(([role, c]) => (
          <span key={role} className="flex items-center gap-1.5">
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.5625rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", padding: "2px 7px", borderRadius: "99px", background: c.bg, color: c.fg }}>
              {c.label}
            </span>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", color: "var(--muted-foreground)" }}>
              {role === "admin" ? "Full access" : role === "editor" ? "Can edit content" : "Read-only"}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── API Key Card ─────────────────────────────────────────────────────────────

interface ApiKeyCardProps {
  icon: React.ReactNode;
  name: string;
  description: string;
  docsUrl?: string;
  status?: CredentialStatus;
  onSave: (v: string) => void;
  onRevoke: () => void;
  onRemove?: () => void;
  /** Resolves with the success text. Throw to show an error under the token. */
  onTest?: () => Promise<string>;
  placeholder?: string;
}

function ApiKeyCard({ icon, name, description, docsUrl, status, onSave, onRevoke, onRemove, onTest, placeholder = "Paste your API key…" }: ApiKeyCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [removing, setRemoving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const connected = !!status?.configured;

  useEffect(() => {
    setTestResult(null);
  }, [status?.configured, status?.last4, status?.updated_at]);

  function handleSave() {
    if (!draft.trim()) return;
    onSave(draft.trim());
    setDraft("");
    setEditing(false);
  }

  async function handleTest() {
    if (!onTest || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult({ ok: true, message: await onTest() });
    } catch (e) {
      const raw = e instanceof Error ? e.message : "Could not test the token";
      setTestResult({
        ok: false,
        message: raw === "no-token" ? "No Figma token is saved. Connect one, then test it." : raw,
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", background: "var(--card)" }}>
      {/* Header row */}
      <div className="flex items-start gap-4 p-5" style={{ borderBottom: connected || editing ? "1px solid var(--border)" : "none" }}>
        {/* Service icon */}
        <div
          style={{ width: "40px", height: "40px", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "var(--muted)" }}
        >
          {icon}
        </div>

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="flex items-center gap-2 mb-1">
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 600, color: "var(--foreground)" }}>
              {name}
            </span>
            <span style={{
              fontFamily: "var(--font-mono)", fontSize: "0.5625rem", fontWeight: 700,
              textTransform: "uppercase", letterSpacing: "0.05em",
              padding: "2px 6px", borderRadius: "99px",
              background: connected ? "var(--success-muted)" : "var(--muted)",
              color: connected ? "var(--success-foreground)" : "var(--muted-foreground)",
            }}>
              {connected ? "Connected" : "Not configured"}
            </span>
          </div>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.5 }}>
            {description}
            {docsUrl && (
              <> — <a href={docsUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary)", textDecoration: "none" }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.textDecoration = "underline")}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.textDecoration = "none")}
              >Get API key ↗</a></>
            )}
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {connected && !editing && !removing && (
            <>
              <button
                onClick={() => { setDraft(""); setEditing(true); }}
                style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 500, color: "var(--foreground)", background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: "pointer", padding: "5px 12px", display: "flex", alignItems: "center", gap: "5px" }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--muted)")}
                onMouseLeave={e => (e.currentTarget.style.background = "none")}
              >
                <RefreshCw size={12} /> Update
              </button>
              <button
                onClick={onRevoke}
                style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 500, color: "var(--danger-foreground)", background: "none", border: "1px solid var(--danger-foreground)", borderRadius: "var(--radius)", cursor: "pointer", padding: "5px 12px" }}
                onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.background = "var(--danger-muted)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "none"; }}
              >
                Revoke
              </button>
            </>
          )}
          {!connected && !editing && !removing && (
            <button
              onClick={() => { setDraft(""); setEditing(true); }}
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 500, color: "var(--primary-foreground)", background: "var(--primary)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", padding: "5px 14px" }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--primary-hover)")}
              onMouseLeave={e => (e.currentTarget.style.background = "var(--primary)")}
            >
              Connect
            </button>
          )}
          {onRemove && !editing && !removing && (
            <button
              onClick={() => setRemoving(true)}
              title="Remove application"
              style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)", padding: 0 }}
              onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.background = "var(--danger-muted)"; el.style.borderColor = "var(--destructive)"; el.style.color = "var(--destructive)"; }}
              onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.background = "none"; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-foreground)"; }}
            >
              <Trash2 size={12} />
            </button>
          )}
          {removing && (
            <>
              <button
                onClick={() => { onRemove?.(); setRemoving(false); }}
                style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--destructive-foreground)", background: "var(--destructive)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", padding: "5px 12px" }}
              >
                Remove
              </button>
              <button
                onClick={() => setRemoving(false)}
                style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--muted)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", color: "var(--muted-foreground)", padding: 0 }}
              >
                <X size={13} />
              </button>
            </>
          )}
          {editing && (
            <button
              onClick={() => setEditing(false)}
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", background: "none", border: "none", cursor: "pointer", padding: "5px 8px" }}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Masked current value — the key itself is write-only and never leaves the server */}
      {connected && !editing && (
        <div
          className="flex items-center gap-3 px-5 py-3"
          style={{ background: "var(--muted)" }}
        >
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.8125rem", color: "var(--muted-foreground)", flex: 1, letterSpacing: "0.05em" }}>
            {maskKey(status?.last4 ?? "")}
          </span>
          {onTest && (
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={testing}
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 500, color: "var(--foreground)", background: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: testing ? "default" : "pointer", padding: "5px 12px", flexShrink: 0, opacity: testing ? 0.7 : 1 }}
              onMouseEnter={e => { if (!testing) e.currentTarget.style.background = "var(--background)"; }}
              onMouseLeave={e => { e.currentTarget.style.background = "var(--card)"; }}
            >
              {testing ? "Testing…" : "Test token"}
            </button>
          )}
          {status?.updated_at && (
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", color: "var(--muted-foreground)" }}>
              Updated {status.updated_at.slice(0, 10)}
            </span>
          )}
        </div>
      )}

      {onTest && testResult && !editing && (
        <div
          className="px-5 py-3"
          style={{ borderTop: "1px solid var(--border)", background: testResult.ok ? "var(--success-muted)" : "var(--danger-muted)" }}
        >
          <p
            role="status"
            style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: testResult.ok ? "var(--success-foreground)" : "var(--danger-foreground)", margin: 0, lineHeight: 1.5 }}
          >
            {testResult.message}
          </p>
        </div>
      )}

      {/* Edit / connect form */}
      {editing && (
        <div className="flex items-center gap-2 px-5 py-4" style={{ background: "var(--muted)" }}>
          <input
            type="password"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={placeholder}
            autoFocus
            onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setEditing(false); }}
            style={{ flex: 1, fontFamily: "var(--font-mono)", fontSize: "0.8125rem", padding: "7px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", outline: "none", background: "var(--input-background)", color: "var(--foreground)" }}
          />
          <button
            onClick={handleSave}
            disabled={!draft.trim()}
            style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--primary-foreground)", background: draft.trim() ? "var(--primary)" : "var(--muted-foreground)", border: "none", borderRadius: "var(--radius)", cursor: draft.trim() ? "pointer" : "default", padding: "7px 16px", flexShrink: 0, transition: "background 0.1s" }}
          >
            Save key
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Storybook URL ────────────────────────────────────────────────────────────

function StorybookUrlCard() {
  const { isAdmin } = useAuth();
  const { storybookUrl, loaded, saveStorybookUrl } = useSiteSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<"set" | "cleared" | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isAdmin) return null;

  const value = draft ?? storybookUrl ?? "";
  const configured = Boolean(storybookUrl);

  async function onSave() {
    const trimmed = value.trim();
    if (trimmed && !isHttpStorybookUrl(trimmed)) {
      setSaved(null);
      setError("Enter an http or https URL, or leave the field blank to clear it.");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await saveStorybookUrl(trimmed ? normalizeStorybookUrl(trimmed) : null);
      setDraft(null);
      setSaved(trimmed ? "set" : "cleared");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the Storybook URL");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="mb-4">
        <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-foreground)", margin: "0 0 2px" }}>
          Storybook
        </h2>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
          One URL for every visitor. It overrides <span style={{ fontFamily: "var(--font-mono)" }}>VITE_STORYBOOK_URL</span>. Local development falls back to localhost only when both are empty.
        </p>
      </div>
      <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", background: "var(--card)" }}>
        <div className="flex items-start gap-4 p-5" style={{ borderBottom: "1px solid var(--border)" }}>
          <div
            style={{ width: "40px", height: "40px", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "var(--muted)" }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#FF4785" d="M16.72 0l-2.2 20.07-11.07 1.86L2.23 1.9 16.72 0z" />
              <path fill="#fff" d="M13.16 5.18l-.3 3.02s-.96-.46-2.05-.46c-1.6 0-1.77.99-1.77 1.24 0 1.34 3.62 1.86 3.62 4.47 0 2.2-1.76 3.5-4.14 3.5-2.02 0-3.17-.97-3.17-.97l.42-3.15s1.12.86 2.2.86c.86 0 1.22-.54 1.22-1.12 0-1.56-3.66-1.63-3.66-4.5 0-2.27 1.62-3.74 4.02-3.74 1.22 0 1.81.38 1.81.38l.2 2.47z" />
            </svg>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="flex items-center gap-2 mb-1">
              <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 600, color: "var(--foreground)" }}>
                Storybook URL
              </span>
              <span style={{
                fontFamily: "var(--font-mono)", fontSize: "0.5625rem", fontWeight: 700,
                textTransform: "uppercase", letterSpacing: "0.05em",
                padding: "2px 6px", borderRadius: "99px",
                background: configured ? "var(--success-muted)" : "var(--muted)",
                color: configured ? "var(--success-foreground)" : "var(--muted-foreground)",
              }}>
                {configured ? "Set" : "Not set"}
              </span>
            </div>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.5 }}>
              Absolute http(s) address of the published Storybook, with no trailing slash. Component pages embed stories from here. Leave blank to clear it.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 px-5 py-4" style={{ background: "var(--muted)" }}>
          <input
            type="url"
            value={loaded ? value : ""}
            disabled={!loaded || busy}
            placeholder={loaded ? "https://example.com/storybook" : "Loading…"}
            onChange={e => { setDraft(e.target.value); setSaved(null); setError(null); }}
            onKeyDown={e => { if (e.key === "Enter") void onSave(); }}
            style={{ flex: 1, fontFamily: "var(--font-mono)", fontSize: "0.8125rem", padding: "7px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", outline: "none", background: "var(--input-background)", color: "var(--foreground)", opacity: loaded ? 1 : 0.6 }}
          />
          <button
            onClick={() => void onSave()}
            disabled={!loaded || busy}
            style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--primary-foreground)", background: loaded && !busy ? "var(--primary)" : "var(--muted-foreground)", border: "none", borderRadius: "var(--radius)", cursor: loaded && !busy ? "pointer" : "default", padding: "7px 16px", flexShrink: 0 }}
            onMouseEnter={e => { if (loaded && !busy) (e.currentTarget as HTMLElement).style.background = "var(--primary-hover)"; }}
            onMouseLeave={e => { if (loaded && !busy) (e.currentTarget as HTMLElement).style.background = "var(--primary)"; }}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        {(error || saved) && (
          <div className="px-5 py-3" style={{ borderTop: "1px solid var(--border)" }}>
            {error && (
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--danger-foreground)", margin: 0 }}>{error}</p>
            )}
            {saved && !error && (
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--success-foreground)", margin: 0 }}>
                {saved === "cleared"
                  ? "Saved. The site-wide Storybook URL is cleared."
                  : "Saved. Story embeds now use this URL."}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ─── API Keys Tab ─────────────────────────────────────────────────────────────

async function testFigmaToken(): Promise<string> {
  let me: { handle: string; email: string };
  try {
    me = await figmaTestToken();
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not test the Figma token";
    if (message === "Could not parse Figma URL" || message.startsWith("Unknown action")) {
      throw new Error("Token test is not available until the figma-proxy Edge Function is deployed.");
    }
    throw e instanceof Error ? e : new Error(message);
  }
  const handle = me.handle.trim();
  const email = me.email.trim();
  if (handle && email) return `Token works. Signed in to Figma as ${handle} (${email}).`;
  if (handle || email) return `Token works. Signed in to Figma as ${handle || email}.`;
  return "Token works, but Figma did not return a handle or email.";
}

function FigmaIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 38 57" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M19 28.5A9.5 9.5 0 1 1 28.5 19 9.5 9.5 0 0 1 19 28.5Z" fill="#1ABCFE"/>
      <path d="M9.5 57A9.5 9.5 0 0 1 9.5 38H19V57Z" fill="#0ACF83"/>
      <path d="M0 19A9.5 9.5 0 0 1 9.5 9.5H19V28.5H9.5A9.5 9.5 0 0 1 0 19Z" fill="#FF7262"/>
      <path d="M0 9.5A9.5 9.5 0 0 1 9.5 0H19V19H9.5A9.5 9.5 0 0 1 0 9.5Z" fill="#F24E1E"/>
      <path d="M19 0H28.5A9.5 9.5 0 0 1 28.5 19H19Z" fill="#FF7262"/>
    </svg>
  );
}

function AnthropicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ color: "#D97706" }}>
      <path d="M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-3.654 0H6.57L0 20h3.603l1.498-3.817h6.807l1.498 3.817h3.604l-6.437-16.48zm-1.35 9.566l2.175-5.559 2.175 5.56H8.823z"/>
    </svg>
  );
}

function OpenAiIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ color: "#059669" }}>
      <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.843-3.372L15.115 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.403-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"/>
    </svg>
  );
}

function AppIcon({ name }: { name: string }) {
  return (
    <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 700, color: avatarColor(name) }}>
      {(name[0] ?? "?").toUpperCase()}
    </span>
  );
}

function ApiKeysTab() {
  const [creds, setCreds] = useState<Record<string, CredentialStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newDraft, setNewDraft] = useState({ label: "", secret: "", description: "" });
  const addNameRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setCreds(await listCredentials());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load credentials");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const customApps = Object.values(creds)
    .filter(c => !isBuiltinService(c.service))
    .sort((a, b) => a.label.localeCompare(b.label));

  const inputStyle: React.CSSProperties = {
    fontFamily: "var(--font-sans)", fontSize: "0.8125rem", padding: "7px 10px",
    border: "1px solid var(--border)", borderRadius: "var(--radius)",
    background: "var(--input-background)", color: "var(--foreground)", outline: "none", width: "100%",
  };

  async function save(service: string, secret: string) {
    setError(null);
    try {
      await setCredential(service, secret);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the key");
    }
  }

  async function revoke(service: string) {
    setError(null);
    try {
      await revokeCredential(service);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not revoke the key");
    }
  }

  const canAdd = Boolean(newDraft.label.trim() && newDraft.secret.trim());

  async function addApplication() {
    if (!canAdd || busy) return;
    setBusy(true);
    setError(null);
    try {
      await createCredential({
        label: newDraft.label,
        secret: newDraft.secret,
        description: newDraft.description,
        existing: Object.keys(creds),
      });
      setNewDraft({ label: "", secret: "", description: "" });
      setAdding(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the API key");
    } finally {
      setBusy(false);
    }
  }

  async function removeApplication(service: string) {
    setError(null);
    try {
      await deleteCredential(service);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the application");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <StorybookUrlCard />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Custom integrations */}
      <section>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-foreground)", margin: "0 0 2px" }}>
              Add an integration
            </h2>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
              Name the service and paste its API key. Built-in Figma and AI keys are listed below.
            </p>
          </div>
          {!adding && (
            <button
              onClick={() => { setAdding(true); setTimeout(() => addNameRef.current?.focus(), 50); }}
              className="flex items-center gap-1.5 px-3 h-9"
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 500, color: "var(--primary-foreground)", background: "var(--primary)", border: "none", borderRadius: "var(--radius)", cursor: "pointer", flexShrink: 0 }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--primary-hover)")}
              onMouseLeave={e => (e.currentTarget.style.background = "var(--primary)")}
            >
              <Plus size={14} /> Add integration
            </button>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {adding && (
            <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", background: "var(--card)" }}>
              <div className="flex items-start gap-4 p-5">
                <div
                  style={{ width: "40px", height: "40px", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "var(--muted)" }}
                >
                  <AppIcon name={newDraft.label || "A"} />
                </div>
                <div className="flex flex-col gap-3" style={{ flex: 1, minWidth: 0 }}>
                  <input
                    ref={addNameRef}
                    value={newDraft.label}
                    onChange={e => setNewDraft(d => ({ ...d, label: e.target.value }))}
                    placeholder="Integration name (e.g. Linear)"
                    onKeyDown={e => { if (e.key === "Enter") void addApplication(); if (e.key === "Escape") setAdding(false); }}
                    style={inputStyle}
                  />
                  <input
                    type="password"
                    value={newDraft.secret}
                    onChange={e => setNewDraft(d => ({ ...d, secret: e.target.value }))}
                    placeholder="Paste API key"
                    onKeyDown={e => { if (e.key === "Enter") void addApplication(); if (e.key === "Escape") setAdding(false); }}
                    style={{ ...inputStyle, fontFamily: "var(--font-mono)" }}
                  />
                  <input
                    value={newDraft.description}
                    onChange={e => setNewDraft(d => ({ ...d, description: e.target.value }))}
                    placeholder="What this key is used for (optional)"
                    onKeyDown={e => { if (e.key === "Enter") void addApplication(); if (e.key === "Escape") setAdding(false); }}
                    style={inputStyle}
                  />
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => void addApplication()}
                    disabled={!canAdd || busy}
                    style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 500, color: "var(--primary-foreground)", background: canAdd ? "var(--primary)" : "var(--muted-foreground)", border: "none", borderRadius: "var(--radius)", cursor: canAdd ? "pointer" : "default", padding: "5px 14px" }}
                  >
                    {busy ? "Adding…" : "Add integration"}
                  </button>
                  <button
                    onClick={() => { setAdding(false); setNewDraft({ label: "", secret: "", description: "" }); }}
                    style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", background: "none", border: "none", cursor: "pointer", padding: "5px 8px" }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {loading && <Spinner />}
          {!loading && customApps.map(app => (
            <ApiKeyCard
              key={app.service}
              icon={<AppIcon name={app.label} />}
              name={app.label}
              description={app.description || `Custom application (${app.service})`}
              docsUrl={app.docs_url || undefined}
              status={app}
              onSave={v => void save(app.service, v)}
              onRevoke={() => void revoke(app.service)}
              onRemove={() => void removeApplication(app.service)}
            />
          ))}

          {!loading && !adding && customApps.length === 0 && (
            <button
              onClick={() => { setAdding(true); setTimeout(() => addNameRef.current?.focus(), 50); }}
              className="flex flex-col items-center gap-2 py-10 w-full"
              style={{ border: "1px dashed var(--border)", borderRadius: "var(--radius)", background: "var(--card)", cursor: "pointer" }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--muted)")}
              onMouseLeave={e => (e.currentTarget.style.background = "var(--card)")}
            >
              <Key size={22} style={{ color: "var(--muted-foreground)", opacity: 0.45 }} />
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: 500, color: "var(--foreground)", margin: 0 }}>
                Add integration
              </p>
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
                Name the service and paste its API key
              </p>
            </button>
          )}
        </div>
      </section>

      {/* Design Tools */}
      <section>
        <div className="mb-4">
          <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-foreground)", margin: "0 0 2px" }}>
            Design Tools
          </h2>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
            Connect your design tool accounts to enable live component previews and metadata sync.
          </p>
        </div>
        <ApiKeyCard
          icon={<FigmaIcon />}
          name="Figma"
          description="Enables live component playground previews, variant exploration, and auto-extracted property documentation from your Figma files"
          docsUrl="https://www.figma.com/developers/api#access-tokens"
          status={creds.figma}
          onSave={v => void save("figma", v)}
          onRevoke={() => void revoke("figma")}
          onTest={testFigmaToken}
          placeholder="figd_…"
        />
      </section>

      <AiAssistAdminSection anthropic={creds.anthropic} openai={creds.openai} />

      {/* AI Models */}
      <section>
        <div className="mb-4">
          <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-foreground)", margin: "0 0 2px" }}>
            AI provider keys
          </h2>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
            Save, update, or remove OpenAI and Claude keys. Values stay on the server; only configured status and the last four characters are shown.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <ApiKeyCard
            icon={<AnthropicIcon />}
            name="Anthropic Claude"
            description="Used to generate AI documentation drafts for imported Figma components — overview paragraphs and usage guidelines"
            docsUrl="https://console.anthropic.com/account/keys"
            status={creds.anthropic}
            onSave={v => void save("anthropic", v)}
            onRevoke={() => void revoke("anthropic")}
            placeholder="sk-ant-…"
          />
          <ApiKeyCard
            icon={<OpenAiIcon />}
            name="OpenAI"
            description="Available for GPT-powered features — alternative AI documentation generation and content analysis"
            docsUrl="https://platform.openai.com/api-keys"
            status={creds.openai}
            onSave={v => void save("openai", v)}
            onRevoke={() => void revoke("openai")}
            placeholder="sk-…"
          />
        </div>
      </section>

      {/* Security note */}
      <div
        className="flex items-start gap-3 p-4"
        style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--muted)" }}
      >
        <Shield size={15} style={{ color: "var(--muted-foreground)", flexShrink: 0, marginTop: "1px" }} />
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.6 }}>
          Keys are stored in Supabase and are write-only: once saved, the value is never sent back to
          any browser — only the last four characters are shown. Requests to Figma and Anthropic are
          made by Edge Functions on the server, so the key is never exposed to page visitors. Revoking
          clears the stored value immediately. Custom applications can be removed entirely; built-in
          integrations cannot.
        </p>
      </div>
    </div>
  );
}

// ─── Tab definitions ─────────────────────────────────────────────────────────

const TABS = [
  { id: "appearance", label: "Appearance", icon: Sun },
  { id: "navigation", label: "Navigation", icon: Compass },
  { id: "apikeys", label: "Integrations", icon: Key   },
  { id: "users",   label: "Users",    icon: Users },
] as const;

function AppearanceTab() {
  const { openWizard } = useSetupWizard();
  return (
    <div className="flex flex-col gap-4" style={{ maxWidth: "32rem" }}>
      <BrandingSettingsCard />
      <section
        style={{
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--card)",
          padding: "20px",
        }}
      >
        <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "1rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 6px" }}>
          Theme
        </h2>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "0 0 16px", lineHeight: 1.6 }}>
          Light, dark, or match this device. System updates when the device does.
          The choice is saved in this browser only. The same control is at the bottom of the docs sidebar, so readers who are not admins can set it too.
        </p>
        <ThemeControl />
      </section>

      <section
        style={{
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--card)",
          padding: "20px",
        }}
      >
        <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "1rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 6px" }}>
          Workspace setup
        </h2>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "0 0 16px", lineHeight: 1.6 }}>
          Run the first-run wizard to choose a blank slate or a starter scaffold, name the design system, pick an icon, and set a default theme.
          Re-running it on a populated workspace shows a warning before the navigation outline is replaced.
        </p>
        <button
          type="button"
          onClick={() => openWizard()}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            fontWeight: 600,
            color: "var(--primary-foreground)",
            background: "var(--primary)",
            border: "none",
            borderRadius: "var(--radius)",
            padding: "8px 14px",
            cursor: "pointer",
          }}
        >
          Run setup wizard
        </button>
      </section>
    </div>
  );
}

type TabId = typeof TABS[number]["id"];

// ─── Admin Page ───────────────────────────────────────────────────────────────

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<TabId>("appearance");
  const { branding } = useSiteSettings();

  return (
    <div style={{ minHeight: "calc(100vh - 56px)", background: "var(--background)" }}>
      {/* Page header */}
      <div style={{ borderBottom: "1px solid var(--border)", background: "var(--card)" }}>
        <div className="max-w-5xl mx-auto px-6">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 pt-5 pb-1">
            <Link
              to="/"
              style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", textDecoration: "none" }}
              onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = "var(--foreground)")}
              onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = "var(--muted-foreground)")}
            >
              {branding.name}
            </Link>
            <ChevronRight size={12} style={{ color: "var(--muted-foreground)" }} />
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--foreground)", fontWeight: 500 }}>
              Settings
            </span>
          </div>

          {/* Title */}
          <div className="flex items-center gap-3 py-4">
            <div
              style={{ width: "36px", height: "36px", borderRadius: "10px", background: "color-mix(in srgb,var(--primary) 10%,transparent)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              <Shield size={18} style={{ color: "var(--primary)" }} />
            </div>
            <div>
              <h1 style={{ fontFamily: "var(--font-sans)", fontSize: "1.25rem", fontWeight: 700, color: "var(--foreground)", margin: 0, letterSpacing: "-0.02em" }}>
                Settings
              </h1>
              <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
                Set the design system name, icon, and version, choose a theme for this browser, manage main navigation, set the Storybook URL, add API integrations, and manage users and roles
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-end gap-0 -mb-px overflow-x-auto">
            {TABS.map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className="flex items-center gap-2 px-4 py-2.5"
                  style={{
                    fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: active ? 600 : 400,
                    color: active ? "var(--primary)" : "var(--muted-foreground)",
                    background: "none", border: "none",
                    borderBottom: active ? "2px solid var(--primary)" : "2px solid transparent",
                    cursor: "pointer", transition: "all 0.1s", marginBottom: "-1px",
                  }}
                  onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.color = "var(--foreground)"; }}
                  onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.color = "var(--muted-foreground)"; }}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab content */}
      <div className="max-w-5xl mx-auto px-6 py-8">
        {activeTab === "appearance" && <AppearanceTab />}
        {activeTab === "navigation" && <NavigationAdminTab />}
        {activeTab === "users"   && <UsersTab />}
        {activeTab === "apikeys" && <ApiKeysTab />}
      </div>
    </div>
  );
}
