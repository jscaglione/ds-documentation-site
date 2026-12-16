import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { DraftComponentSummary, listDraftComponents, publishDocComponents } from "../lib/api";

export function ComponentDraftsPage() {
  const { canEdit } = useAuth();
  const [drafts, setDrafts] = useState<DraftComponentSummary[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    listDraftComponents()
      .then(rows => { if (!cancelled) setDrafts(rows); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load drafts"); });
    return () => { cancelled = true; };
  }, [notice]);

  if (!canEdit) {
    return <Lead title="Drafts are for editors" body="Sign in as an editor or admin to review imported drafts." />;
  }
  if (error) return <Lead title="Could not load drafts" body={error} />;
  if (!drafts) return <Lead title="Loading" body="Loading draft components…" />;
  if (drafts.length === 0) return <Lead title="No drafts" body="Imported components show up here until they are published." />;

  function toggle(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function publish() {
    setBusy(true);
    setError("");
    try {
      await publishDocComponents([...selected]);
      setSelected(new Set());
      setNotice(`Published ${selected.size}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 style={titleStyle}>Draft components</h1>
      <p style={bodyStyle}>
        These imported pages are hidden from visitors. Publishing does not change the prose.
      </p>
      <div className="flex items-center gap-2 mb-4">
        <button type="button" onClick={() => setSelected(new Set(drafts.map(row => row.id)))} style={quietButton}>
          Select all
        </button>
        <button type="button" onClick={() => setSelected(new Set())} style={quietButton}>Clear</button>
        <button type="button" onClick={() => void publish()} disabled={busy || selected.size === 0} style={primaryButton(busy || selected.size === 0)}>
          {busy ? "Publishing…" : `Publish ${selected.size || ""}`.trim()}
        </button>
      </div>
      {error && <p style={{ color: "#991B1B", fontFamily: "var(--font-sans)", fontSize: "0.8125rem" }}>{error}</p>}
      <ul className="flex flex-col" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {drafts.map(row => (
          <li key={row.id} className="flex items-center gap-3 py-2" style={{ borderTop: "1px solid var(--border)" }}>
            <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
            <Link to={`/components/${row.slug}`} style={{ fontFamily: "var(--font-sans)", color: "var(--foreground)", fontWeight: 600 }}>
              {row.displayName}
            </Link>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>{row.slug}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Lead({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h1 style={titleStyle}>{title}</h1>
      <p style={bodyStyle}>{body}</p>
    </div>
  );
}

const titleStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1.75rem",
  fontWeight: 700,
  letterSpacing: "-0.03em",
  color: "var(--foreground)",
  margin: "0 0 0.5rem",
};

const bodyStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.9375rem",
  color: "var(--muted-foreground)",
  margin: "0 0 1.25rem",
  maxWidth: "58ch",
  lineHeight: 1.6,
};

const quietButton: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "5px 10px",
  cursor: "pointer",
};

function primaryButton(disabled: boolean): CSSProperties {
  return {
    fontFamily: "var(--font-sans)",
    fontSize: "0.8125rem",
    fontWeight: 600,
    color: "#fff",
    background: disabled ? "var(--muted-foreground)" : "var(--primary)",
    border: "none",
    borderRadius: "var(--radius)",
    padding: "7px 14px",
    cursor: disabled ? "not-allowed" : "pointer",
  };
}
