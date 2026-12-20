import { useEffect, useId, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useEditMode } from "../contexts/EditModeContext";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import { useAiAssistPage } from "../contexts/AiAssistContext";
import { aiGenerateDoc } from "../lib/api";
import {
  AI_SECTION_IDS,
  AI_SECTION_LABELS,
  applyGeneratedCopy,
  existingNeedsApplyChoice,
  providerLabel,
  selectedGeneratedCopy,
  type AiSectionId,
  type ApplyMode,
  type GeneratedDocCopy,
} from "../lib/aiAssist";

export function shouldShowAiAssistButton(input: {
  isEditing: boolean;
  canEdit: boolean;
  ready: boolean;
}): boolean {
  return input.isEditing && input.canEdit && input.ready;
}

export function AiAssistLauncher() {
  const { isEditing } = useEditMode();
  const { canEdit } = useAuth();
  const { aiAssistStatus, refreshAiAssistStatus } = useSiteSettings();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isEditing && canEdit) void refreshAiAssistStatus();
  }, [isEditing, canEdit, refreshAiAssistStatus]);

  if (!shouldShowAiAssistButton({ isEditing, canEdit, ready: aiAssistStatus.ready })) {
    return null;
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 h-8"
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "0.8125rem",
          fontWeight: 500,
          color: "var(--primary-foreground)",
          background: "var(--primary)",
          border: "none",
          borderRadius: "var(--radius)",
          cursor: "pointer",
        }}
      >
        <Sparkles size={13} />
        Generate with AI
      </button>
      <AiAssistDialog
        open={open}
        onClose={() => {
          setOpen(false);
          buttonRef.current?.focus();
        }}
      />
    </>
  );
}

export function AiAssistDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { aiAssistStatus } = useSiteSettings();
  const { page } = useAiAssistPage();
  const { figmaBlocks } = useEditMode();
  const [sections, setSections] = useState<AiSectionId[]>([...AI_SECTION_IDS]);
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<GeneratedDocCopy | null>(null);
  const [modes, setModes] = useState<Partial<Record<AiSectionId, ApplyMode>>>({});
  const [applied, setApplied] = useState<Partial<Record<AiSectionId, boolean>>>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPreview(null);
      setError(null);
      setBusy(false);
      setApplied({});
      setModes({});
      setInstructions("");
      setSections([...AI_SECTION_IDS]);
    }
  }, [open]);

  const available = page?.targets ?? [];
  const availableIds = new Set(available.map(target => target.id));

  async function generate() {
    if (!page) {
      setError("This page has no editable documentation fields for AI Assist.");
      return;
    }
    const chosen = sections.filter(id => availableIds.has(id));
    if (!chosen.length) {
      setError("Choose at least one section that this page can edit.");
      return;
    }
    setBusy(true);
    setError(null);
    setPreview(null);
    setApplied({});
    try {
      const existingCopy: Record<string, string> = {};
      for (const target of available) existingCopy[target.label] = target.read();
      const figmaBlock = figmaBlocks.find(block => block.fetchState === "done" && block.nodeName);
      const result = await aiGenerateDoc({
        pageTitle: page.pageTitle,
        designSystem: page.designSystem,
        section: page.section,
        existingCopy,
        props: page.props,
        nodeName: page.figma?.nodeName ?? figmaBlock?.nodeName ?? page.pageTitle,
        nodeType: page.figma?.nodeType ?? figmaBlock?.nodeType,
        nodeDescription: page.figma?.nodeDescription ?? figmaBlock?.nodeDescription,
        componentProps: page.figma?.componentProps ?? figmaBlock?.componentProps ?? page.props,
        targetSections: chosen,
        extraInstructions: instructions,
      });
      setPreview(result);
      const nextModes: Partial<Record<AiSectionId, ApplyMode>> = {};
      for (const target of available) {
        nextModes[target.id] = existingNeedsApplyChoice(target.read()) ? "append" : "replace";
      }
      setModes(nextModes);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Generation failed";
      if (message === "ai-disabled") setError("AI Assist is turned off in Settings.");
      else if (message === "no-key") setError("The primary AI provider has no saved key. Ask an admin to add one in Settings.");
      else setError(message);
    } finally {
      setBusy(false);
    }
  }

  function applySection(id: AiSectionId) {
    if (!preview || !page) return;
    const target = page.targets.find(item => item.id === id);
    const generated = selectedGeneratedCopy(preview, [id])[id];
    if (!target || !generated) return;
    const existing = target.read();
    const mode = existingNeedsApplyChoice(existing) ? (modes[id] ?? "append") : "replace";
    target.write(applyGeneratedCopy(existing, generated, mode));
    setApplied(current => ({ ...current, [id]: true }));
  }

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="closerequest"
      onClose={onClose}
      className="p-0"
      style={{
        width: "min(40rem, calc(100vw - 2rem))",
        maxHeight: "calc(100vh - 2rem)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        background: "var(--card)",
        color: "var(--foreground)",
        padding: 0,
      }}
    >
      <style>{`
        dialog:modal { overscroll-behavior: contain; }
        dialog::backdrop { background: rgba(15, 23, 42, 0.45); overflow: hidden; overscroll-behavior: contain; }
      `}</style>
      <div className="flex items-start justify-between gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
        <div>
          <h2 id={titleId} style={{ fontFamily: "var(--font-sans)", fontSize: "1.05rem", fontWeight: 700, margin: 0 }}>
            Generate with AI
          </h2>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "4px 0 0" }}>
            Using {providerLabel(aiAssistStatus.provider)} · {aiAssistStatus.model}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", padding: 0 }}
        >
          <X size={16} />
        </button>
      </div>

      <div className="px-5 py-4 flex flex-col gap-4" style={{ overflow: "auto" }}>
        <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
          <legend style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, marginBottom: "8px" }}>
            Target sections
          </legend>
          <div className="flex flex-col gap-2">
            {AI_SECTION_IDS.map(id => {
              const enabled = availableIds.has(id);
              return (
                <label key={id} className="flex items-center gap-2" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: enabled ? "var(--foreground)" : "var(--muted-foreground)" }}>
                  <input
                    type="checkbox"
                    checked={sections.includes(id) && enabled}
                    disabled={!enabled}
                    onChange={e => {
                      setSections(current => e.target.checked ? [...current, id] : current.filter(item => item !== id));
                    }}
                  />
                  {AI_SECTION_LABELS[id]}
                  {!enabled ? " (not on this page)" : ""}
                </label>
              );
            })}
          </div>
        </fieldset>

        <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600 }}>
            Extra instructions (optional)
          </span>
          <textarea
            value={instructions}
            onChange={e => setInstructions(e.target.value)}
            rows={3}
            placeholder="Tone, audience, or details to emphasize"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.8125rem",
              padding: "8px 10px",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              background: "var(--input-background)",
              color: "var(--foreground)",
              resize: "vertical",
            }}
          />
        </label>

        <button
          type="button"
          onClick={() => void generate()}
          disabled={busy}
          style={{
            alignSelf: "flex-start",
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            fontWeight: 600,
            color: "var(--primary-foreground)",
            background: busy ? "var(--muted-foreground)" : "var(--primary)",
            border: "none",
            borderRadius: "var(--radius)",
            cursor: busy ? "default" : "pointer",
            padding: "7px 16px",
          }}
        >
          {busy ? "Generating…" : preview ? "Generate again" : "Generate preview"}
        </button>

        {error && (
          <p role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--danger-foreground)", margin: 0 }}>
            {error}
          </p>
        )}

        {preview && (
          <div className="flex flex-col gap-3">
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, margin: 0 }}>
              Preview — nothing is written until you apply a section
            </p>
            {available.map(target => {
              const generated = preview[target.id]?.trim();
              if (!generated || !sections.includes(target.id)) return null;
              const existing = target.read();
              const needsChoice = existingNeedsApplyChoice(existing);
              return (
                <div key={target.id} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "12px" }}>
                  <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 700, margin: "0 0 6px" }}>
                    {target.label}
                  </p>
                  <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", whiteSpace: "pre-wrap", margin: "0 0 10px", lineHeight: 1.55 }}>
                    {generated}
                  </p>
                  {needsChoice && (
                    <div className="flex items-center gap-3 mb-2">
                      <label className="flex items-center gap-1.5" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem" }}>
                        <input
                          type="radio"
                          name={`apply-${target.id}`}
                          checked={(modes[target.id] ?? "append") === "append"}
                          onChange={() => setModes(current => ({ ...current, [target.id]: "append" }))}
                        />
                        Append
                      </label>
                      <label className="flex items-center gap-1.5" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem" }}>
                        <input
                          type="radio"
                          name={`apply-${target.id}`}
                          checked={modes[target.id] === "replace"}
                          onChange={() => setModes(current => ({ ...current, [target.id]: "replace" }))}
                        />
                        Replace
                      </label>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => applySection(target.id)}
                    disabled={!!applied[target.id]}
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "var(--primary-foreground)",
                      background: applied[target.id] ? "var(--muted-foreground)" : "var(--primary)",
                      border: "none",
                      borderRadius: "var(--radius)",
                      cursor: applied[target.id] ? "default" : "pointer",
                      padding: "5px 12px",
                    }}
                  >
                    {applied[target.id] ? "Applied" : needsChoice ? "Apply to section" : "Insert into section"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
}
