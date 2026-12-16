import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { ResyncPanel, SyncBadge } from "../components/ResyncPanel";
import {
  ComponentThumbnail,
  DocComponent,
  DocComponentLoad,
  figmaDiscardDrafts,
  loadComponentThumbnails,
  loadDocComponentBySlug,
  saveDocComponentProse,
  setDocComponentPublished,
} from "../lib/api";

// Hand-rolled, not DocPage: DocPage embeds Storybook on every /components path.
// Storybook links on imported pages are a later step.

export function ImportedComponentPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { canEdit } = useAuth();
  const navigate = useNavigate();
  const [load, setLoad] = useState<DocComponentLoad | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [thumbs, setThumbs] = useState<ComponentThumbnail[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoad(null);
    setError(null);
    loadDocComponentBySlug(slug)
      .then(async result => {
        if (cancelled) return;
        setLoad(result);
        if (result.state !== "ready") return;
        setDescription(textField(result.component.content.description));
        setBody(textField(result.component.content.body));
        const images = await loadComponentThumbnails(result.component.id);
        if (!cancelled) setThumbs(images);
      })
      .catch(e => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load this component");
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (error) return <Message title="Could not load this component" body={error} />;
  if (!load) return <Message title="Loading" body="Loading this component…" />;

  if (load.state === "unconfigured") {
    return (
      <Message
        title="Supabase is not configured"
        body="Add the Supabase URL and anon key, then restart the dev server."
      />
    );
  }
  if (load.state === "unavailable") {
    return (
      <Message
        title="Imported components are not available yet"
        body="Apply the latest Supabase migration, then reload this page."
      />
    );
  }

  const component = load.state === "ready" ? visibleComponent(load.component, canEdit) : null;
  if (!component) {
    return (
      <Message
        title="Component not found"
        body="No published component uses this address. Drafts are visible to editors only."
      />
    );
  }

  async function saveProse() {
    setSaving(true);
    setNotice("");
    try {
      await saveDocComponentProse(component.id, { description, body });
      setNotice("Saved. A later Figma refresh will not replace this text.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function discardDraft() {
    setSaving(true);
    setNotice("");
    try {
      await figmaDiscardDrafts({ componentIds: [component.id] });
      navigate("/components/drafts");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not discard this draft");
      setSaving(false);
    }
  }

  async function togglePublished() {
    setSaving(true);
    setNotice("");
    try {
      const next = component.status !== "published";
      await setDocComponentPublished(component.id, next);
      setLoad({
        state: "ready",
        component: {
          ...component,
          status: next ? "published" : "draft",
          publishedAt: next ? new Date().toISOString() : null,
        },
      });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not update publishing");
    } finally {
      setSaving(false);
    }
  }

  const image = thumbs.find(thumb => thumb.url);

  return (
    <div>
      <div style={{ paddingBottom: "2rem", borderBottom: "1px solid var(--border)", marginBottom: "2rem" }}>
        <div className="flex items-center gap-3 flex-wrap" style={{ marginBottom: "0.75rem" }}>
          <h1
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "2rem",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.2,
              color: "var(--foreground)",
              margin: 0,
            }}
          >
            {component.displayName}
          </h1>
          {component.status === "draft" && (
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.6875rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "#9A3412",
                background: "#FFF7ED",
                borderRadius: "var(--radius)",
                padding: "2px 8px",
              }}
            >
              Draft
            </span>
          )}
          {canEdit && (
            <button type="button" onClick={() => void togglePublished()} disabled={saving} style={quietButton}>
              {component.status === "published" ? "Unpublish" : "Publish"}
            </button>
          )}
          <SyncBadge status={component.syncStatus} checkedAt={component.lastCheckedAt} />
          {canEdit && component.status === "draft" && (
            <button type="button" onClick={() => setConfirmDiscard(true)} disabled={saving} style={quietButton}>
              Discard draft
            </button>
          )}
        </div>
        {canEdit ? (
          <textarea
            value={description}
            onChange={event => setDescription(event.target.value)}
            rows={3}
            style={fieldStyle}
            aria-label="Overview"
          />
        ) : (
          <p style={ledeStyle}>{description || "Imported from Figma. This page has no overview yet."}</p>
        )}
      </div>
      {canEdit && component.figmaNodeId && (
        <ResyncPanel componentIds={[component.id]} sourceId={component.figmaSourceId} />
      )}
      {image?.url && (
        <img
          src={image.url}
          alt=""
          style={{
            maxWidth: "100%",
            height: "auto",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--muted)",
            marginBottom: "1.5rem",
          }}
        />
      )}
      {canEdit ? (
        <div className="flex flex-col gap-3">
          <textarea
            value={body}
            onChange={event => setBody(event.target.value)}
            rows={8}
            placeholder="Usage notes. This text stays when Figma data is refreshed."
            style={fieldStyle}
            aria-label="Usage notes"
          />
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => void saveProse()} disabled={saving} style={quietButton}>
              {saving ? "Saving…" : "Save text"}
            </button>
            <Link to="/components/drafts" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--primary)" }}>
              All drafts
            </Link>
          </div>
          {notice && <p style={ledeStyle}>{notice}</p>}
          {confirmDiscard && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(15, 23, 42, 0.45)" }}>
              <div role="dialog" aria-modal="true" aria-labelledby="discard-draft-title" className="p-5" style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", maxWidth: "420px" }}>
                <h2 id="discard-draft-title" style={{ fontFamily: "var(--font-sans)", fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)", margin: "0 0 0.5rem" }}>
                  Discard this draft?
                </h2>
                <p style={ledeStyle}>
                  {component.displayName} and its stored thumbnails will be deleted. Published pages are not affected. This cannot be undone.
                </p>
                <div className="flex items-center gap-2 mt-4">
                  <button type="button" onClick={() => setConfirmDiscard(false)} style={quietButton}>Cancel</button>
                  <button type="button" onClick={() => void discardDraft()} disabled={saving} style={quietButton}>
                    {saving ? "Discarding…" : "Discard draft"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        body && <p style={{ ...ledeStyle, color: "var(--foreground)", whiteSpace: "pre-wrap" }}>{body}</p>
      )}
    </div>
  );
}

const ledeStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1rem",
  color: "var(--muted-foreground)",
  lineHeight: 1.65,
  margin: 0,
  maxWidth: "62ch",
};

const fieldStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.9375rem",
  color: "var(--foreground)",
  background: "var(--background)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius)",
  padding: "10px 12px",
  width: "100%",
  maxWidth: "68ch",
  lineHeight: 1.6,
};

const quietButton: CSSProperties = {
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

function visibleComponent(component: DocComponent, canEdit: boolean): DocComponent | null {
  if (component.status === "draft" && !canEdit) return null;
  return component;
}

function textField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div style={{ paddingTop: "1rem" }}>
      <h1
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "1.5rem",
          fontWeight: 700,
          letterSpacing: "-0.02em",
          color: "var(--foreground)",
          margin: "0 0 0.5rem",
        }}
      >
        {title}
      </h1>
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "0.9375rem",
          color: "var(--muted-foreground)",
          lineHeight: 1.6,
          margin: 0,
          maxWidth: "52ch",
        }}
      >
        {body}
      </p>
    </div>
  );
}
