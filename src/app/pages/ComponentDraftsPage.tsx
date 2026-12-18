import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { ResyncPanel, SyncBadge } from "../components/ResyncPanel";
import { useDocComponentLabel } from "../lib/docComponentLabels";
import {
  DraftComponentSummary,
  DraftTokenSummary,
  figmaDiscardDrafts,
  listDraftComponents,
  listDraftTokens,
  publishDocComponents,
} from "../lib/api";
import { DRAFTS_CHANGED_EVENT } from "../lib/figma/draftsChanged";

type Confirm =
  | { kind: "selected" }
  | { kind: "run"; runId: string }
  | null;

export function ComponentDraftsPage() {
  const { canEdit } = useAuth();
  const [drafts, setDrafts] = useState<DraftComponentSummary[] | null>(null);
  const [tokens, setTokens] = useState<DraftTokenSummary[] | null>(null);
  const [selectedComponents, setSelectedComponents] = useState<Set<string>>(new Set());
  const [selectedTokens, setSelectedTokens] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const refresh = () => setReloadKey(key => key + 1);
    window.addEventListener(DRAFTS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(DRAFTS_CHANGED_EVENT, refresh);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listDraftComponents(), listDraftTokens()])
      .then(([rows, tokenRows]) => {
        if (cancelled) return;
        setDrafts(rows);
        setTokens(tokenRows);
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load drafts"); });
    return () => { cancelled = true; };
  }, [notice, reloadKey]);

  if (!canEdit) {
    return <Lead title="Drafts are for editors" body="Sign in as an editor or admin to review imported drafts." />;
  }
  if (error) return <Lead title="Could not load drafts" body={error} />;
  if (!drafts || !tokens) return <Lead title="Loading" body="Loading draft components…" />;
  if (drafts.length === 0 && tokens.length === 0) {
    return <Lead title="No drafts" body="Imported components and tokens show up here until they are published or discarded." />;
  }

  const runIds = [...new Set([
    ...drafts.map(row => row.importRunId),
    ...tokens.map(row => row.importRunId),
  ].filter((id): id is string => Boolean(id)))];

  function toggle(set: Set<string>, id: string, update: (next: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  }

  async function publish() {
    setBusy(true);
    setError("");
    try {
      await publishDocComponents([...selectedComponents]);
      setSelectedComponents(new Set());
      setNotice(`Published ${selectedComponents.size}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!confirm) return;
    setBusy(true);
    setError("");
    try {
      const result = confirm.kind === "run"
        ? await figmaDiscardDrafts({ runIds: [confirm.runId] })
        : await figmaDiscardDrafts({
          componentIds: [...selectedComponents],
          tokenIds: [...selectedTokens],
        });
      setSelectedComponents(new Set());
      setSelectedTokens(new Set());
      setConfirm(null);
      setNotice(`Discarded ${result.discardedComponents} components and ${result.discardedTokens} tokens.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not discard");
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
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <button
          type="button"
          onClick={() => {
            setSelectedComponents(new Set(drafts.map(row => row.id)));
            setSelectedTokens(new Set(tokens.map(row => row.id)));
          }}
          style={quietButton}
        >
          Select all
        </button>
        <button type="button" onClick={() => { setSelectedComponents(new Set()); setSelectedTokens(new Set()); }} style={quietButton}>Clear</button>
        <button type="button" onClick={() => void publish()} disabled={busy || selectedComponents.size === 0} style={primaryButton(busy || selectedComponents.size === 0)}>
          {busy ? "Working…" : `Publish ${selectedComponents.size || ""}`.trim()}
        </button>
        <button
          type="button"
          onClick={() => setConfirm({ kind: "selected" })}
          disabled={busy || (selectedComponents.size + selectedTokens.size === 0)}
          style={dangerButton(busy || selectedComponents.size + selectedTokens.size === 0)}
        >
          Discard selected
        </button>
      </div>
      {runIds.map(runId => (
        <div key={runId} className="mb-3">
          <button type="button" onClick={() => setConfirm({ kind: "run", runId })} disabled={busy} style={dangerButton(busy)}>
            Discard this import
          </button>
        </div>
      ))}
      {error && <p style={{ color: "var(--danger-foreground)", fontFamily: "var(--font-sans)", fontSize: "0.8125rem" }}>{error}</p>}
      {notice && <p style={{ color: "var(--success-foreground)", fontFamily: "var(--font-sans)", fontSize: "0.8125rem" }}>{notice}</p>}
      {canEdit && (
        <ResyncPanel
          componentIds={[...selectedComponents]}
          tokenIds={[...selectedTokens]}
          sourceId={drafts.find(row => row.sourceId)?.sourceId ?? null}
        />
      )}
      <h2 style={sectionStyle}>Components</h2>
      <ul className="flex flex-col" style={{ listStyle: "none", margin: "0 0 1.5rem", padding: 0 }}>
        {drafts.map(row => (
          <li key={row.id} className="flex items-center gap-3 py-2" style={{ borderTop: "1px solid var(--border)" }}>
            <input type="checkbox" checked={selectedComponents.has(row.id)} onChange={() => toggle(selectedComponents, row.id, setSelectedComponents)} />
            <DraftComponentLink row={row} />
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>{row.slug}</span>
            <SyncBadge status={row.syncStatus} checkedAt={row.lastCheckedAt} />
          </li>
        ))}
      </ul>
      <h2 style={sectionStyle}>Tokens</h2>
      <ul className="flex flex-col" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {tokens.map(row => (
          <li key={row.id} className="flex items-center gap-3 py-2" style={{ borderTop: "1px solid var(--border)" }}>
            <input type="checkbox" checked={selectedTokens.has(row.id)} onChange={() => toggle(selectedTokens, row.id, setSelectedTokens)} />
            <span style={{ fontFamily: "var(--font-sans)", color: "var(--foreground)" }}>
              {row.collection ? `${row.collection} / ${row.name}` : row.name}
            </span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>{row.tokenType}</span>
          </li>
        ))}
      </ul>
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(15, 23, 42, 0.45)" }}>
          <div role="dialog" aria-modal="true" aria-labelledby="discard-title" className="p-5" style={{ background: "var(--card)", borderRadius: "var(--radius)", border: "1px solid var(--border)", maxWidth: "420px" }}>
            <h2 id="discard-title" style={{ ...titleStyle, fontSize: "1.15rem" }}>Discard drafts?</h2>
            <p style={bodyStyle}>
              {confirm.kind === "run"
                ? "This deletes every draft component and draft token from that import, including stored thumbnails. Published pages stay."
                : `This deletes ${selectedComponents.size} draft components and ${selectedTokens.size} draft tokens, including stored thumbnails. Published pages stay.`}
              {" "}This cannot be undone.
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setConfirm(null)} style={quietButton}>Cancel</button>
              <button type="button" onClick={() => void discard()} disabled={busy} style={dangerButton(busy)}>
                {busy ? "Discarding…" : "Discard"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DraftComponentLink({ row }: { row: DraftComponentSummary }) {
  const label = useDocComponentLabel(row.slug, row.displayName);
  return (
    <Link to={`/components/${row.slug}`} style={{ fontFamily: "var(--font-sans)", color: "var(--foreground)", fontWeight: 600 }}>
      {label}
    </Link>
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

const sectionStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.6875rem",
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: "var(--muted-foreground)",
  margin: "0 0 0.5rem",
};

function dangerButton(disabled: boolean): CSSProperties {
  return {
    fontFamily: "var(--font-sans)",
    fontSize: "0.75rem",
    fontWeight: 600,
    color: disabled ? "var(--muted-foreground)" : "var(--danger-foreground)",
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "5px 10px",
    cursor: disabled ? "not-allowed" : "pointer",
  };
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
    color: "var(--primary-foreground)",
    background: disabled ? "var(--muted-foreground)" : "var(--primary)",
    border: "none",
    borderRadius: "var(--radius)",
    padding: "7px 14px",
    cursor: disabled ? "not-allowed" : "pointer",
  };
}
