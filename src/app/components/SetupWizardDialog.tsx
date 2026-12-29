import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, Check, Layers, LayoutTemplate } from "lucide-react";
import { useOverlayDialog } from "../hooks/useOverlayDialog";
import type { ThemeChoice } from "../lib/theme";
import {
  DEFAULT_WORKSPACE_NAME,
  defaultSetupForm,
  navPreviewForTemplate,
  starterComponentSummary,
  wizardBack,
  wizardNext,
  type NavSystem,
  type SetupFormState,
  type SetupStep,
  type SetupTemplate,
} from "../lib/workspaceSetup";
import { DEFAULT_BRAND_ICON, displayBrandVersion, isBrandIconId } from "../lib/branding";
import { BrandIconPicker } from "./BrandIconPicker";
import { BrandMark } from "./BrandMark";

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const STEP_LABELS: Record<SetupStep, string> = {
  1: "Template",
  2: "Details",
  3: "Review",
};

export function SetupWizardDialog({
  open,
  rerun = false,
  systems,
  initialForm,
  busy = false,
  error = null,
  onClose,
  onFinish,
}: {
  open: boolean;
  rerun?: boolean;
  systems: NavSystem[];
  initialForm?: Partial<SetupFormState>;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onFinish: (form: SetupFormState) => void;
}) {
  const titleId = useId();
  const descId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [form, setForm] = useState<SetupFormState>(() => ({ ...defaultSetupForm(), ...initialForm }));
  const initialFormRef = useRef(initialForm);
  initialFormRef.current = initialForm;

  useEffect(() => {
    if (!open) return;
    setForm({ ...defaultSetupForm(), ...initialFormRef.current });
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);

  useOverlayDialog({
    active: open,
    containerRef,
    returnFocusRef,
    onClose,
  });

  if (!open) return null;

  const includeComponents = form.template === "starter" && form.includeComponentScaffold;
  const preview = navPreviewForTemplate(form.template, systems, includeComponents);
  const canFinish = !busy;

  function patch(update: Partial<SetupFormState>) {
    setForm(current => ({
      ...current,
      ...update,
      nameError: update.name !== undefined ? null : current.nameError,
      versionError: update.version !== undefined ? null : current.versionError,
    }));
  }

  function goNext() {
    setForm(current => wizardNext(current));
  }

  function goBack() {
    setForm(current => wizardBack(current));
  }

  function finish() {
    const next = wizardNext({ ...form, step: 2 });
    if (next.nameError || next.versionError) {
      setForm({ ...form, step: 2, nameError: next.nameError, versionError: next.versionError });
      return;
    }
    onFinish({
      ...form,
      name: form.name.trim(),
      icon: isBrandIconId(form.icon) ? form.icon : DEFAULT_BRAND_ICON,
      version: form.version.trim(),
    });
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "color-mix(in srgb, var(--foreground) 45%, transparent)" }}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="flex flex-col w-full max-w-xl"
        style={{
          background: "var(--card)",
          borderRadius: "var(--radius)",
          border: "1px solid var(--border)",
          maxHeight: "min(88vh, 760px)",
          boxShadow: "0 16px 40px color-mix(in srgb, var(--foreground) 18%, transparent)",
          outline: "none",
        }}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
          <div>
            <p style={{ fontFamily: "var(--font-mono)", fontSize: "0.6875rem", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted-foreground)", margin: "0 0 6px" }}>
              Workspace setup
            </p>
            <h2 id={titleId} style={{ fontFamily: "var(--font-sans)", fontSize: "1.05rem", fontWeight: 600, color: "var(--foreground)", margin: 0 }}>
              {form.step === 1 && "Choose a starting template"}
              {form.step === 2 && "Name this workspace"}
              {form.step === 3 && "Review and finish"}
            </h2>
            <p id={descId} style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "4px 0 0", lineHeight: 1.5 }}>
              {form.step === 1 && "Pick a blank site or a short starter outline. You can change pages later in edit mode."}
              {form.step === 2 && "These details are saved with the documentation. Theme can still be changed in this browser."}
              {form.step === 3 && "Confirm the outline, then open Overview."}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close setup" style={quietButton}>Close</button>
        </div>

        <div className="px-5 pt-4">
          <ol className="flex items-center gap-2 m-0 p-0" style={{ listStyle: "none" }} aria-label="Setup progress">
            {([1, 2, 3] as SetupStep[]).map(step => {
              const current = form.step === step;
              const done = form.step > step;
              return (
                <li key={step} className="flex items-center gap-2" style={{ flex: 1 }}>
                  <span
                    aria-current={current ? "step" : undefined}
                    className="flex items-center gap-2"
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.75rem",
                      fontWeight: current ? 600 : 500,
                      color: current || done ? "var(--foreground)" : "var(--muted-foreground)",
                    }}
                  >
                    <span
                      aria-hidden
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: "99px",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: current || done ? "var(--primary)" : "var(--muted)",
                        color: current || done ? "var(--primary-foreground)" : "var(--muted-foreground)",
                        fontFamily: "var(--font-mono)",
                        fontSize: "0.6875rem",
                        fontWeight: 700,
                      }}
                    >
                      {done ? <Check size={12} /> : step}
                    </span>
                    {STEP_LABELS[step]}
                  </span>
                  {step < 3 && <span aria-hidden style={{ flex: 1, height: 1, background: "var(--border)" }} />}
                </li>
              );
            })}
          </ol>
        </div>

        <div className="flex-1 overflow-auto px-5 py-4">
          {rerun && (
            <WarningBanner>
              This workspace already has documentation. Applying a template resets the Web navigation and starter structure. Saved page text stays in place, and pages left out of the template leave the sidebar.
            </WarningBanner>
          )}

          {form.step === 1 && (
            <div className="flex flex-col gap-3" role="radiogroup" aria-label="Starting template">
              <TemplateCard
                selected={form.template === "blank"}
                title="Blank slate"
                description="A minimal Overview page and an empty nav tree, ready for Figma import or pages you add yourself."
                icon={<LayoutTemplate size={18} />}
                onSelect={() => patch({ template: "blank", includeComponentScaffold: false })}
              />
              <TemplateCard
                selected={form.template === "starter"}
                title="Starter scaffold"
                description="Overview, Getting Started, Foundations for Colors, Typography, and Spacing, and an empty Components section. No sample components."
                icon={<Layers size={18} />}
                onSelect={() => patch({ template: "starter" })}
              />
              {form.template === "starter" && (
                <label className="flex items-start gap-3" style={{ cursor: "pointer", padding: "4px 2px 0", minHeight: 44 }}>
                  <input
                    type="checkbox"
                    checked={form.includeComponentScaffold}
                    onChange={event => patch({ includeComponentScaffold: event.target.checked })}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    <span style={{ ...labelStyle, display: "block" }}>Include common components</span>
                    <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", lineHeight: 1.5 }}>
                      Off by default. Adds editable pages for {starterComponentSummary()}. Other sample components stay out of the sidebar.
                    </span>
                  </span>
                </label>
              )}
            </div>
          )}

          {form.step === 2 && (
            <div className="flex flex-col gap-5">
              <label className="flex flex-col gap-1.5">
                <span style={labelStyle}>Design system name</span>
                <input
                  type="text"
                  value={form.name}
                  placeholder={DEFAULT_WORKSPACE_NAME}
                  autoComplete="organization"
                  aria-invalid={form.nameError ? true : undefined}
                  aria-describedby={form.nameError ? "setup-name-error" : undefined}
                  onChange={event => patch({ name: event.target.value })}
                  onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); goNext(); } }}
                  style={{
                    ...inputStyle,
                    borderColor: form.nameError ? "var(--destructive)" : "var(--border)",
                  }}
                />
                {form.nameError && (
                  <span id="setup-name-error" role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--destructive)" }}>
                    {form.nameError}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-1.5">
                <span style={labelStyle}>Design system version</span>
                <input
                  type="text"
                  value={form.version}
                  placeholder="Optional, e.g. 1.0"
                  aria-invalid={form.versionError ? true : undefined}
                  aria-describedby={form.versionError ? "setup-version-error" : undefined}
                  onChange={event => patch({ version: event.target.value })}
                  style={{
                    ...inputStyle,
                    borderColor: form.versionError ? "var(--destructive)" : "var(--border)",
                  }}
                />
                {form.versionError && (
                  <span id="setup-version-error" role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--destructive)" }}>
                    {form.versionError}
                  </span>
                )}
              </label>

              <div>
                <p id="setup-icon-label" style={{ ...labelStyle, marginBottom: 8 }}>Design system icon</p>
                <BrandIconPicker
                  value={isBrandIconId(form.icon) ? form.icon : DEFAULT_BRAND_ICON}
                  labelledBy="setup-icon-label"
                  onChange={icon => patch({ icon })}
                />
              </div>

              <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
                <legend style={{ ...labelStyle, marginBottom: 8 }}>Default theme</legend>
                <div className="flex gap-2" role="radiogroup" aria-label="Default theme">
                  {THEME_OPTIONS.map(option => {
                    const selected = form.theme === option.value;
                    return (
                      <label
                        key={option.value}
                        className="flex-1 flex items-center justify-center"
                        style={{
                          ...choiceChip(selected),
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="radio"
                          name="setup-theme"
                          value={option.value}
                          checked={selected}
                          onChange={() => patch({ theme: option.value })}
                          className="sr-only"
                          style={{ position: "absolute", opacity: 0, pointerEvents: "none" }}
                        />
                        {option.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <label className="flex items-start gap-3" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={form.openFigmaImport}
                  onChange={event => patch({ openFigmaImport: event.target.checked })}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <span style={{ ...labelStyle, display: "block" }}>Open Figma Import after finishing</span>
                  <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)", lineHeight: 1.5 }}>
                    Opens the import dialog on Overview so you can bring in components next.
                  </span>
                </span>
              </label>
            </div>
          )}

          {form.step === 3 && (
            <div className="flex flex-col gap-4">
              {rerun && (
                <WarningBanner>
                  Finish applies this template over the current workspace. Navigation updates to the outline below.
                </WarningBanner>
              )}
              <SummaryRow label="Template" value={form.template === "blank" ? "Blank slate" : "Starter scaffold"} />
              {form.template === "starter" && (
                <SummaryRow
                  label="Common components"
                  value={includeComponents ? starterComponentSummary() : "Not included"}
                />
              )}
              <SummaryRow label="Design system name" value={form.name.trim() || DEFAULT_WORKSPACE_NAME} />
              <SummaryRow label="Design system version" value={displayBrandVersion(form.version) ?? "Not set"} />
              <div className="flex items-baseline justify-between gap-4">
                <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)" }}>Design system icon</span>
                <BrandMark icon={isBrandIconId(form.icon) ? form.icon : DEFAULT_BRAND_ICON} />
              </div>
              <SummaryRow label="Default theme" value={form.theme === "system" ? "System" : form.theme === "dark" ? "Dark" : "Light"} />
              <SummaryRow label="After finishing" value={form.openFigmaImport ? "Open Overview, then Figma Import" : "Open Overview"} />
              <div>
                <p style={{ ...labelStyle, marginBottom: 8 }}>Navigation preview</p>
                <div
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    background: "var(--muted)",
                    padding: "12px 14px",
                  }}
                >
                  {preview.map(section => (
                    <div key={section.title} style={{ marginBottom: 10 }}>
                      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--muted-foreground)", margin: "0 0 4px" }}>
                        {section.title}
                      </p>
                      {section.items.length === 0 ? (
                        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
                          Empty — add pages or import from Figma
                        </p>
                      ) : (
                        <ul style={{ margin: 0, paddingLeft: 18 }}>
                          {section.items.map(item => (
                            <li key={item.path} style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--foreground)", lineHeight: 1.6 }}>
                              {item.label}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--destructive)", margin: "12px 0 0" }}>
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4" style={{ borderTop: "1px solid var(--border)" }}>
          <button type="button" onClick={onClose} style={quietButton}>Cancel</button>
          <div className="flex items-center gap-2">
            {form.step > 1 && (
              <button type="button" onClick={goBack} style={quietButton}>Back</button>
            )}
            {form.step < 3 ? (
              <button type="button" onClick={goNext} style={primaryButton(false)}>Next</button>
            ) : (
              <button type="button" onClick={finish} disabled={!canFinish} style={primaryButton(!canFinish)}>
                {busy ? "Saving…" : "Finish"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function TemplateCard({
  selected,
  title,
  description,
  icon,
  onSelect,
}: {
  selected: boolean;
  title: string;
  description: string;
  icon: ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className="flex items-start gap-3 text-left w-full"
      style={{
        padding: "14px 14px",
        borderRadius: "var(--radius)",
        border: selected ? "1px solid var(--primary)" : "1px solid var(--border)",
        background: selected ? "color-mix(in srgb, var(--primary) 8%, var(--card))" : "var(--card)",
        cursor: "pointer",
      }}
    >
      <span
        aria-hidden
        style={{
          width: 36,
          height: 36,
          borderRadius: "var(--radius)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: selected ? "color-mix(in srgb, var(--primary) 14%, transparent)" : "var(--muted)",
          color: selected ? "var(--primary)" : "var(--muted-foreground)",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <span>
        <span style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 600, color: "var(--foreground)" }}>
          {title}
        </span>
        <span style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", marginTop: 4, lineHeight: 1.5 }}>
          {description}
        </span>
      </span>
    </button>
  );
}

function WarningBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 mb-4 p-3"
      style={{
        background: "var(--warning-muted)",
        border: "1px solid var(--warning-foreground)",
        borderRadius: "var(--radius)",
      }}
    >
      <AlertTriangle size={15} style={{ color: "var(--warning-foreground)", flexShrink: 0, marginTop: 2 }} />
      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--warning-foreground)", margin: 0, lineHeight: 1.5 }}>
        {children}
      </p>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)" }}>{label}</span>
      <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--foreground)", textAlign: "right" }}>{value}</span>
    </div>
  );
}

const labelStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.8125rem",
  fontWeight: 600,
  color: "var(--foreground)",
};

const inputStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.875rem",
  padding: "8px 10px",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  background: "var(--input-background)",
  color: "var(--foreground)",
  outline: "none",
  width: "100%",
};

const quietButton: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 500,
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "7px 12px",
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

function choiceChip(selected: boolean): CSSProperties {
  return {
    fontFamily: "var(--font-sans)",
    fontSize: "0.8125rem",
    fontWeight: 600,
    color: selected ? "var(--primary)" : "var(--foreground)",
    background: selected ? "color-mix(in srgb, var(--primary) 10%, transparent)" : "var(--card)",
    border: selected ? "1px solid var(--primary)" : "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "8px 10px",
  };
}
