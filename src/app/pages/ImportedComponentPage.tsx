import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import { useEditMode } from "../contexts/EditModeContext";
import { useSegment } from "../contexts/SegmentContext";
import { useRegisterAiAssistPage } from "../hooks/useRegisterAiAssistPage";
import { AI_SECTION_LABELS } from "../lib/aiAssist";
import { ResyncPanel, SyncBadge } from "../components/ResyncPanel";
import { ImportedComponentArticle, type ImportedProseSaveStatus } from "../components/ImportedComponentArticle";
import {
  forgetImportedProse,
  readImportedProse,
  rememberImportedProse,
  subscribeDocComponentLabels,
} from "../lib/docComponentLabels";
import {
  applyImportedProseEdit,
  canEditImportedProse,
  type ImportedProse,
} from "../lib/docComponentProse";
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

const EMPTY_PROSE: ImportedProse = { displayName: "", description: "", body: "" };

export function ImportedComponentPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { canEdit } = useAuth();
  const { isEditing } = useEditMode();
  const { activeSegment } = useSegment();
  const editable = canEditImportedProse(isEditing, canEdit);
  const navigate = useNavigate();
  const [load, setLoad] = useState<DocComponentLoad | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prose, setProse] = useState<ImportedProse>(EMPTY_PROSE);
  const [resetKey, setResetKey] = useState(0);
  const [thumbs, setThumbs] = useState<ComponentThumbnail[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<ImportedProseSaveStatus>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const proseRef = useRef(prose);
  const savedRef = useRef(prose);
  const assistPage = useMemo(() => {
    if (load?.state !== "ready") return null;
    return {
      pageTitle: prose.displayName || load.component.displayName,
      designSystem: activeSegment?.label,
      section: "Imported component",
      figma: {
        nodeName: load.component.name,
        nodeDescription: prose.description,
      },
      targets: [
        {
          id: "overview" as const,
          label: AI_SECTION_LABELS.overview,
          read: () => proseRef.current.description,
          write: (value: string) => {
            const next = { ...proseRef.current, description: value };
            proseRef.current = next;
            setProse(next);
            setResetKey(key => key + 1);
            rememberImportedProse(load.component.slug, next);
            void saveDocComponentProse(load.component.id, next);
          },
        },
        {
          id: "usageGuidelines" as const,
          label: AI_SECTION_LABELS.usageGuidelines,
          read: () => proseRef.current.body,
          write: (value: string) => {
            const next = { ...proseRef.current, body: value };
            proseRef.current = next;
            setProse(next);
            setResetKey(key => key + 1);
            rememberImportedProse(load.component.slug, next);
            void saveDocComponentProse(load.component.id, next);
          },
        },
        {
          id: "accessibilityNotes" as const,
          label: AI_SECTION_LABELS.accessibilityNotes,
          read: () => proseRef.current.body,
          write: (value: string) => {
            const next = { ...proseRef.current, body: value };
            proseRef.current = next;
            setProse(next);
            setResetKey(key => key + 1);
            rememberImportedProse(load.component.slug, next);
            void saveDocComponentProse(load.component.id, next);
          },
        },
      ],
    };
  }, [activeSegment?.label, load, prose.displayName, prose.description]);
  useRegisterAiAssistPage(assistPage);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const saveGeneration = useRef(0);
  const slugRef = useRef(slug);
  proseRef.current = prose;
  slugRef.current = slug;

  useEffect(() => {
    return subscribeDocComponentLabels(() => {
      const cached = readImportedProse(slugRef.current);
      if (!cached) return;
      const current = proseRef.current;
      const saved = savedRef.current;
      const dirty =
        current.displayName !== saved.displayName
        || current.description !== saved.description
        || current.body !== saved.body;
      if (dirty) return;
      if (
        current.displayName === cached.displayName
        && current.description === cached.description
        && current.body === cached.body
      ) return;
      proseRef.current = cached;
      savedRef.current = cached;
      setProse(cached);
      setResetKey(key => key + 1);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoad(null);
    setError(null);
    setSaveStatus("idle");
    setSaveMessage("");
    setNotice("");
    setConfirmDiscard(false);
    loadDocComponentBySlug(slug)
      .then(async result => {
        if (cancelled) return;
        setLoad(result);
        if (result.state !== "ready") return;
        const server = proseFrom(result.component);
        // A title edited earlier in this visit wins over a row that has not caught up.
        const next = readImportedProse(result.component.slug) ?? server;
        savedRef.current = next;
        proseRef.current = next;
        setProse(next);
        setResetKey(key => key + 1);
        if (!readImportedProse(result.component.slug)) rememberImportedProse(result.component.slug, next);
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

  function commitProse(field: keyof ImportedProse, value: string) {
    const draft = { ...proseRef.current, [field]: value };
    const result = applyImportedProseEdit(savedRef.current, draft);
    const normalized =
      result.prose.displayName !== draft.displayName ||
      result.prose.description !== draft.description ||
      result.prose.body !== draft.body;
    proseRef.current = result.prose;
    setProse(result.prose);
    if (normalized) setResetKey(key => key + 1);
    rememberImportedProse(component.slug, result.prose);

    if (result.titleReverted && !result.changed) {
      setSaveStatus("error");
      setSaveMessage("A title is required. The previous title was kept.");
      return;
    }
    if (!result.changed) return;

    const pending = {
      id: component.id,
      slug: component.slug,
      prose: result.prose,
      titleReverted: result.titleReverted,
    };
    const generation = ++saveGeneration.current;
    if (slugRef.current === pending.slug) {
      setSaveStatus("saving");
      setSaveMessage("Saving…");
    }
    queueRef.current = queueRef.current.then(async () => {
      const stillHere = () => slugRef.current === pending.slug && saveGeneration.current === generation;
      try {
        await saveDocComponentProse(pending.id, pending.prose);
        rememberImportedProse(pending.slug, pending.prose);
        if (slugRef.current !== pending.slug) return;
        savedRef.current = pending.prose;
        setLoad(prev => prev && prev.state === "ready"
          ? {
            state: "ready",
            component: {
              ...prev.component,
              displayName: pending.prose.displayName,
              content: {
                ...prev.component.content,
                description: pending.prose.description,
                body: pending.prose.body,
              },
            },
          }
          : prev);
        if (!stillHere()) return;
        setSaveStatus("saved");
        setSaveMessage(pending.titleReverted
          ? "Saved. A title is required, so the previous title was kept."
          : "Saved");
      } catch (e) {
        if (!stillHere()) return;
        setSaveStatus("error");
        setSaveMessage(e instanceof Error ? e.message : "Could not save. Your text is still here.");
      }
    });
  }

  async function discardDraft() {
    setSaving(true);
    setNotice("");
    try {
      await figmaDiscardDrafts({ componentIds: [component.id] });
      forgetImportedProse(component.slug);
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
          displayName: prose.displayName || component.displayName,
          content: {
            ...component.content,
            description: prose.description,
            body: prose.body,
          },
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
      <ImportedComponentArticle
        displayName={prose.displayName}
        description={prose.description}
        body={prose.body}
        editable={editable}
        resetKey={resetKey}
        saveStatus={saveStatus}
        saveMessage={saveMessage}
        imageUrl={image?.url}
        onCommit={commitProse}
        afterOverview={canEdit && component.figmaNodeId ? (
          <ResyncPanel componentIds={[component.id]} sourceId={component.figmaSourceId} />
        ) : null}
        meta={
          <>
            {component.status === "draft" && <DraftBadge />}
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
            {canEdit && (
              <Link to="/components/drafts" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--primary)" }}>
                All drafts
              </Link>
            )}
          </>
        }
      />
      {notice && (
        <p style={{ ...ledeNotice, marginTop: "0.75rem" }}>{notice}</p>
      )}
      {confirmDiscard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(15, 23, 42, 0.45)" }}>
          <div role="dialog" aria-modal="true" aria-labelledby="discard-draft-title" className="p-5" style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", maxWidth: "420px" }}>
            <h2 id="discard-draft-title" style={{ fontFamily: "var(--font-sans)", fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)", margin: "0 0 0.5rem" }}>
              Discard this draft?
            </h2>
            <p style={ledeNotice}>
              {prose.displayName || component.displayName} and its stored thumbnails will be deleted. Published pages are not affected. This cannot be undone.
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
  );
}

function proseFrom(component: DocComponent): ImportedProse {
  return {
    displayName: component.displayName.trim() || "Component",
    description: textField(component.content.description),
    body: textField(component.content.body),
  };
}

function visibleComponent(component: DocComponent, canEdit: boolean): DocComponent | null {
  if (component.status === "draft" && !canEdit) return null;
  return component;
}

function textField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function DraftBadge() {
  return (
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
        marginTop: "0.35rem",
      }}
    >
      Draft
    </span>
  );
}

const ledeNotice: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "1rem",
  color: "var(--muted-foreground)",
  lineHeight: 1.65,
  margin: 0,
  maxWidth: "62ch",
};

const quietButton: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "5px 10px",
  cursor: "pointer",
  marginTop: "0.35rem",
};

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
