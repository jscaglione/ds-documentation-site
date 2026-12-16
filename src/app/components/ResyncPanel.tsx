import { useState, type CSSProperties, type ReactNode } from "react";
import {
  ComponentResyncDiff,
  TokenResyncDiff,
  figmaResyncApply,
  figmaResyncCheck,
} from "../lib/api";

const BADGE: Record<string, { label: string; color: string; bg: string }> = {
  unknown: { label: "Not checked", color: "var(--muted-foreground)", bg: "var(--muted)" },
  in_sync: { label: "In sync", color: "var(--success-foreground)", bg: "var(--success-muted)" },
  changes: { label: "Changes available", color: "var(--warning-foreground)", bg: "var(--warning-muted)" },
  removed: { label: "Removed in Figma", color: "var(--danger-foreground)", bg: "var(--danger-muted)" },
};

export function SyncBadge({ status, checkedAt }: { status: string | null; checkedAt?: string | null }) {
  const tone = BADGE[status ?? "unknown"] ?? BADGE.unknown;
  const when = checkedAt ? ` · ${checkedAt.slice(0, 16).replace("T", " ")}` : "";
  return (
    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: tone.color, background: tone.bg, borderRadius: "var(--radius)", padding: "2px 6px" }}>
      {tone.label}{when}
    </span>
  );
}

export function ResyncPanel({
  componentIds = [],
  tokenIds = [],
  sourceId,
}: {
  componentIds?: string[];
  tokenIds?: string[];
  sourceId?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [components, setComponents] = useState<ComponentResyncDiff[] | null>(null);
  const [tokens, setTokens] = useState<TokenResyncDiff[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");

  async function check(scope: "selected" | "source") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await figmaResyncCheck(scope === "source" && sourceId
        ? { sourceId }
        : { componentIds, tokenIds });
      setComponents(result.components);
      setTokens(result.tokens);
      const next = new Set<string>();
      for (const row of result.components) {
        for (const change of row.changes) if (change.applies) next.add(`${row.id}:${change.field}`);
      }
      for (const row of result.tokens) {
        for (const change of row.changes) if (change.applies) next.add(`${row.id}:${change.field}`);
      }
      setPicked(next);
      if (result.retryAfter) setNotice(`Figma rate limit. Retry after ${result.retryAfter}. Some rows were not checked.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check Figma");
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!components || !tokens) return;
    setBusy(true);
    setError("");
    try {
      const result = await figmaResyncApply({
        components: components.filter(row => row.syncStatus === "changes").map(row => ({
          id: row.id,
          fields: row.changes.filter(change => change.applies && picked.has(`${row.id}:${change.field}`)).map(change => change.field),
        })),
        tokens: tokens.filter(row => row.syncStatus === "changes").map(row => ({
          id: row.id,
          fields: row.changes.filter(change => change.applies && picked.has(`${row.id}:${change.field}`)).map(change => change.field),
        })),
      });
      setNotice(result.retryAfter
        ? `Applied ${result.applied}. Rate limit, retry after ${result.retryAfter}.`
        : `Applied ${result.applied} update${result.applied === 1 ? "" : "s"}. Published pages stay published. Page text was not changed.`);
      setComponents(null);
      setTokens(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply updates");
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: string) {
    setPicked(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3" style={{ margin: "1rem 0" }}>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={() => void check("selected")} disabled={busy || (componentIds.length + tokenIds.length === 0 && !sourceId)} style={quiet}>
          {busy ? "Checking…" : "Check for updates"}
        </button>
        {sourceId && (
          <button type="button" onClick={() => void check("source")} disabled={busy} style={quiet}>
            Check this file
          </button>
        )}
      </div>
      {error && <p style={{ ...note, color: "var(--danger-foreground)" }}>{error}</p>}
      {notice && <p style={{ ...note, color: "var(--success-foreground)" }}>{notice}</p>}
      {components && tokens && (
        <div className="flex flex-col gap-3">
          {components.map(row => (
            <DiffBlock key={row.id} title={row.displayName} status={row.syncStatus}>
              {row.syncStatus === "removed" && <p style={note}>Removed in Figma. The page is kept.</p>}
              {row.changes.map(change => (
                <label key={change.field} className="flex items-start gap-2" style={{ cursor: change.applies ? "pointer" : "default" }}>
                  <input
                    type="checkbox"
                    checked={change.applies && picked.has(`${row.id}:${change.field}`)}
                    disabled={!change.applies}
                    onChange={() => toggle(`${row.id}:${change.field}`)}
                  />
                  <span style={note}>
                    <strong>{change.field}</strong>: {change.before || "—"} → {change.after || "—"}
                    {!change.applies && " (page text is not replaced)"}
                  </span>
                </label>
              ))}
            </DiffBlock>
          ))}
          {tokens.map(row => (
            <DiffBlock key={row.id} title={row.name} status={row.syncStatus}>
              {row.syncStatus === "removed" && <p style={note}>Removed in Figma. The token is kept.</p>}
              {row.changes.map(change => (
                <label key={change.field} className="flex items-start gap-2">
                  <input type="checkbox" checked={picked.has(`${row.id}:${change.field}`)} onChange={() => toggle(`${row.id}:${change.field}`)} />
                  <span style={note}><strong>{change.field}</strong>: {change.before || "—"} → {change.after || "—"}</span>
                </label>
              ))}
            </DiffBlock>
          ))}
          <button type="button" onClick={() => void apply()} disabled={busy} style={quiet}>
            Apply selected Figma changes
          </button>
        </div>
      )}
    </div>
  );
}

function DiffBlock({ title, status, children }: { title: string; status: string; children: ReactNode }) {
  return (
    <section className="p-3" style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
      <div className="flex items-center gap-2 mb-2">
        <strong style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", color: "var(--foreground)" }}>{title}</strong>
        <SyncBadge status={status} />
      </div>
      {children}
    </section>
  );
}

const note: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  color: "var(--muted-foreground)",
  margin: 0,
  lineHeight: 1.45,
};

const quiet: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius)",
  padding: "5px 10px",
  cursor: "pointer",
};
