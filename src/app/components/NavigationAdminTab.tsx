import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMainNavigation } from "../contexts/MainNavigationContext";
import {
  addNavigationSection,
  canHideOrDeleteSection,
  childItemCount,
  deleteNavigationSection,
  descriptionAfterTemplateChange,
  displayNavPrefix,
  formatNavSlug,
  isMutationError,
  moveNavigationSection,
  renameNavigationSection,
  resolvedSectionDescription,
  SECTION_DESCRIPTION_MAX_LENGTH,
  setNavigationSectionVisible,
  uniqueNavSlug,
  validateNavSlug,
  validateSectionDescription,
  type MainNavigationConfig,
  type MainNavigationSection,
} from "../lib/mainNavigation";
import { NAV_TEMPLATES, navTemplateById, type NavTemplateId } from "../lib/navTemplates";
import { resolveDesignSystem } from "../lib/resolveNavigation";
import { isSupabaseConfigured } from "../lib/supabase";

const fieldStyle = {
  width: "100%",
  fontFamily: "var(--font-sans)",
  fontSize: "0.875rem",
  color: "var(--foreground)",
  background: "var(--background)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "8px 10px",
} as const;

const labelStyle = {
  display: "block",
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "var(--muted-foreground)",
  marginBottom: "6px",
} as const;

function iconButtonStyle(disabled = false) {
  return {
    width: "28px",
    height: "28px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "none",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    cursor: disabled ? "default" : "pointer",
    color: "var(--muted-foreground)",
    opacity: disabled ? 0.4 : 1,
  } as const;
}

function newSectionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `custom-${crypto.randomUUID()}`;
  return `custom-${Date.now().toString(36)}`;
}

function DescriptionField({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  id: string;
}) {
  return (
    <label className="md:col-span-2">
      <span style={{ ...labelStyle, display: "flex", justifyContent: "space-between", gap: "12px" }}>
        <span>Description</span>
        <span style={{ fontWeight: 500 }}>{value.length} / {SECTION_DESCRIPTION_MAX_LENGTH}</span>
      </span>
      <input
        id={id}
        value={value}
        maxLength={SECTION_DESCRIPTION_MAX_LENGTH}
        onChange={event => onChange(event.target.value.slice(0, SECTION_DESCRIPTION_MAX_LENGTH))}
        style={fieldStyle}
        autoComplete="off"
      />
    </label>
  );
}

export function NavigationAdminTab() {
  const { config, saveConfig, saving, error, loaded } = useMainNavigation();
  const [localError, setLocalError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [templateId, setTemplateId] = useState<NavTemplateId>("blank");
  const [description, setDescription] = useState(navTemplateById("blank").description);
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const rows = useMemo(() => {
    return config.sections.map(section => {
      const system = resolveDesignSystem(section);
      return {
        section,
        childCount: childItemCount(system.nav),
      };
    });
  }, [config]);

  const deleteTarget = rows.find(row => row.section.id === deleteId) ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (deleteTarget && !dialog.open) dialog.showModal();
    if (!deleteTarget && dialog.open) dialog.close();
  }, [deleteTarget]);

  async function persist(next: MainNavigationConfig) {
    setLocalError(null);
    try {
      await saveConfig(next);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not save navigation.");
    }
  }

  function startAdd() {
    setAdding(true);
    setLabel("");
    setSlug("");
    setSlugTouched(false);
    setTemplateId("blank");
    setDescription(navTemplateById("blank").description);
    setDescriptionTouched(false);
    setLocalError(null);
  }

  async function submitAdd() {
    const nextSlug = (slugTouched ? slug : uniqueNavSlug(label, config.sections)).trim();
    const slugError = validateNavSlug({ slug: nextSlug, sections: config.sections });
    if (!label.trim()) {
      setLocalError("Enter a section label.");
      return;
    }
    if (slugError) {
      setLocalError(slugError);
      return;
    }
    const descriptionError = validateSectionDescription(description);
    if (descriptionError) {
      setLocalError(descriptionError);
      return;
    }
    const next = addNavigationSection(config, {
      id: newSectionId(),
      label,
      slug: nextSlug,
      templateId,
      description,
    });
    if (isMutationError(next)) {
      setLocalError(next.error);
      return;
    }
    await persist(next);
    setAdding(false);
  }

  function startEdit(section: MainNavigationSection) {
    setEditingId(section.id);
    setEditLabel(section.label);
    setEditSlug(section.slug);
    setEditDescription(resolvedSectionDescription(section));
    setLocalError(null);
  }

  async function submitEdit(section: MainNavigationSection) {
    const descriptionError = validateSectionDescription(editDescription);
    if (descriptionError) {
      setLocalError(descriptionError);
      return;
    }
    const next = renameNavigationSection(config, section.id, {
      label: editLabel,
      slug: editSlug,
      description: editDescription,
    });
    if (isMutationError(next)) {
      setLocalError(next.error);
      return;
    }
    await persist(next);
    setEditingId(null);
  }

  async function move(id: string, direction: "up" | "down") {
    await persist(moveNavigationSection(config, id, direction));
  }

  async function toggleVisible(section: MainNavigationSection) {
    const next = setNavigationSectionVisible(config, section.id, !section.visible);
    if (isMutationError(next)) {
      setLocalError(next.error);
      return;
    }
    await persist(next);
  }

  async function confirmDelete() {
    if (!deleteId) return;
    const next = deleteNavigationSection(config, deleteId);
    if (isMutationError(next)) {
      setLocalError(next.error);
      setDeleteId(null);
      return;
    }
    await persist(next);
    setDeleteId(null);
  }

  const banner = localError || error;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "1rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 6px" }}>
            Main navigation
          </h2>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.6, maxWidth: "62ch" }}>
            Add, rename, reorder, hide, or delete the top-level sections in the docs switcher.
            Editors can still change page content inside a section. Only admins can change this outline.
          </p>
        </div>
        <button
          type="button"
          onClick={startAdd}
          disabled={!isSupabaseConfigured || saving}
          className="flex items-center gap-2"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            fontWeight: 600,
            color: "var(--primary-foreground)",
            background: "var(--primary)",
            border: "none",
            borderRadius: "var(--radius)",
            padding: "8px 14px",
            cursor: !isSupabaseConfigured || saving ? "default" : "pointer",
            opacity: !isSupabaseConfigured || saving ? 0.6 : 1,
            alignSelf: "flex-start",
          }}
        >
          <Plus size={14} />
          Add section
        </button>
      </div>

      {!isSupabaseConfigured && (
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
          Connect Supabase to save navigation changes. The docs currently use the built-in sections.
        </p>
      )}

      {banner && (
        <div
          role="alert"
          style={{
            background: "var(--danger-muted)",
            border: "1px solid var(--danger-foreground)",
            borderRadius: "var(--radius)",
            padding: "10px 12px",
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--danger-foreground)",
          }}
        >
          {banner}
        </div>
      )}

      {adding && (
        <section
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--card)",
            padding: "20px",
          }}
        >
          <h3 style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 16px" }}>
            New section
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label>
              <span style={labelStyle}>Label</span>
              <input
                value={label}
                onChange={event => {
                  const next = event.target.value;
                  setLabel(next);
                  if (!slugTouched) setSlug(uniqueNavSlug(next, config.sections));
                }}
                style={fieldStyle}
                autoComplete="off"
              />
            </label>
            <label>
              <span style={labelStyle}>URL slug</span>
              <input
                value={slug}
                onChange={event => {
                  setSlugTouched(true);
                  setSlug(formatNavSlug(event.target.value) || event.target.value.toLowerCase());
                }}
                style={fieldStyle}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="md:col-span-2">
              <span style={labelStyle}>Starter scaffold</span>
              <select
                value={templateId}
                onChange={event => {
                  const next = event.target.value as NavTemplateId;
                  setTemplateId(next);
                  setDescription(current => descriptionAfterTemplateChange(current, descriptionTouched, next));
                }}
                style={fieldStyle}
              >
                {NAV_TEMPLATES.map(template => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
              </select>
            </label>
            <DescriptionField
              id="new-section-description"
              value={description}
              onChange={value => {
                setDescriptionTouched(true);
                setDescription(value);
              }}
            />
          </div>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", margin: "12px 0 16px" }}>
            {NAV_TEMPLATES.find(template => template.id === templateId)?.description}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void submitAdd()}
              disabled={saving}
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "var(--primary-foreground)",
                background: "var(--primary)",
                border: "none",
                borderRadius: "var(--radius)",
                padding: "8px 14px",
                cursor: saving ? "default" : "pointer",
              }}
            >
              Create section
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.8125rem",
                color: "var(--foreground)",
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                padding: "8px 14px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          overflow: "hidden",
          background: "var(--card)",
        }}
      >
        <div
          className="hidden md:grid gap-3 px-4 py-2"
          style={{
            gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr) 88px 88px minmax(180px,auto)",
            borderBottom: "1px solid var(--border)",
            background: "var(--muted)",
          }}
        >
          {["Label", "URL prefix", "Pages", "Status", "Actions"].map(heading => (
            <span
              key={heading}
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.6875rem",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--muted-foreground)",
              }}
            >
              {heading}
            </span>
          ))}
        </div>

        {!loaded && (
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, padding: "16px" }}>
            Loading navigation…
          </p>
        )}

        {rows.map((row, index) => {
          const { section, childCount } = row;
          const editing = editingId === section.id;
          const locked = !canHideOrDeleteSection(config, section.id);
          return (
            <div
              key={section.id}
              className="grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_88px_88px_minmax(180px,auto)] gap-3 px-4 py-3"
              style={{
                borderBottom: index < rows.length - 1 ? "1px solid var(--border)" : "none",
                opacity: section.visible ? 1 : 0.72,
              }}
            >
              <div>
                {editing ? (
                  <input
                    value={editLabel}
                    onChange={event => setEditLabel(event.target.value)}
                    style={fieldStyle}
                    aria-label={`Rename ${section.label}`}
                  />
                ) : (
                  <div>
                    <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.875rem", fontWeight: 600, color: "var(--foreground)" }}>
                      {section.label}
                    </div>
                    <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
                      {section.builtin ? "Built-in" : "Custom"}
                    </div>
                    <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", marginTop: "2px" }}>
                      {resolvedSectionDescription(section)}
                    </div>
                  </div>
                )}
              </div>
              <div>
                {editing ? (
                  <input
                    value={editSlug}
                    onChange={event => setEditSlug(event.target.value)}
                    style={fieldStyle}
                    aria-label={`URL slug for ${section.label}`}
                    spellCheck={false}
                  />
                ) : (
                  <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.8125rem", color: "var(--foreground)" }}>
                    {displayNavPrefix(section.slug)}
                  </code>
                )}
              </div>
              <div style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--foreground)" }}>
                {childCount}
              </div>
              <div>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.625rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    padding: "2px 7px",
                    borderRadius: "99px",
                    background: section.visible ? "var(--success-muted)" : "var(--muted)",
                    color: section.visible ? "var(--success-foreground)" : "var(--muted-foreground)",
                  }}
                >
                  {section.visible ? "Visible" : "Hidden"}
                </span>
              </div>
              {editing && (
                <div className="md:col-span-5">
                  <DescriptionField
                    id={`edit-section-description-${section.id}`}
                    value={editDescription}
                    onChange={setEditDescription}
                  />
                </div>
              )}
              <div className="flex items-center gap-1.5 flex-wrap">
                {editing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void submitEdit(section)}
                      style={{
                        padding: "4px 8px",
                        fontFamily: "var(--font-sans)",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        color: "var(--primary-foreground)",
                        background: "var(--primary)",
                        border: "none",
                        borderRadius: "var(--radius)",
                        cursor: "pointer",
                      }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      style={iconButtonStyle()}
                      title="Cancel"
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => startEdit(section)} style={iconButtonStyle()} title="Rename">
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void move(section.id, "up")}
                      disabled={index === 0 || saving}
                      style={iconButtonStyle(index === 0 || saving)}
                      title="Move up"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void move(section.id, "down")}
                      disabled={index === rows.length - 1 || saving}
                      style={iconButtonStyle(index === rows.length - 1 || saving)}
                      title="Move down"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleVisible(section)}
                      disabled={locked || saving}
                      style={iconButtonStyle(locked || saving)}
                      title={locked ? "Keep at least one visible section" : section.visible ? "Hide section" : "Show section"}
                    >
                      {section.visible ? <EyeOff size={12} /> : <Eye size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(section.id)}
                      disabled={locked || saving}
                      style={iconButtonStyle(locked || saving)}
                      title={locked ? "Keep at least one visible section" : "Delete section"}
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="delete-section-title"
        onClose={() => setDeleteId(null)}
        style={{
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--card)",
          color: "var(--foreground)",
          padding: "20px",
          maxWidth: "28rem",
          width: "calc(100% - 32px)",
        }}
      >
        <h3 id="delete-section-title" style={{ fontFamily: "var(--font-sans)", fontSize: "1rem", fontWeight: 600, margin: "0 0 8px" }}>
          Delete {deleteTarget?.section.label ?? "section"}?
        </h3>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "0 0 16px", lineHeight: 1.6 }}>
          This removes the section from the public navigation.
          {deleteTarget ? ` It currently has ${deleteTarget.childCount} child ${deleteTarget.childCount === 1 ? "page" : "pages"}.` : ""}
        </p>
        <form method="dialog" className="flex items-center gap-2">
          <button
            type="submit"
            value="cancel"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.8125rem",
              color: "var(--foreground)",
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: "8px 14px",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirmDelete()}
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: "var(--destructive-foreground)",
              background: "var(--destructive)",
              border: "none",
              borderRadius: "var(--radius)",
              padding: "8px 14px",
              cursor: "pointer",
            }}
          >
            Delete section
          </button>
        </form>
      </dialog>
      <style>{`
        dialog:modal { overscroll-behavior: contain; }
        dialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: color-mix(in srgb, var(--foreground) 40%, transparent); }
      `}</style>
    </div>
  );
}
