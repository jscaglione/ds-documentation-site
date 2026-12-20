import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import {
  ANTHROPIC_MODEL_CHOICES,
  OPENAI_MODEL_CHOICES,
  aiAssistReady,
  providerLabel,
  publicCredentialStatus,
  type AiAssistSettings,
  type AiProvider,
  type CredentialPublicStatus,
} from "../lib/aiAssist";

interface Props {
  anthropic?: CredentialPublicStatus | { service: string; last4: string; configured: boolean; updated_at: string; secret?: unknown };
  openai?: CredentialPublicStatus | { service: string; last4: string; configured: boolean; updated_at: string; secret?: unknown };
}

export function AiAssistAdminSection({ anthropic, openai }: Props) {
  const { aiAssist, saveAiAssist, loaded } = useSiteSettings();
  const [draft, setDraft] = useState<AiAssistSettings>(aiAssist);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDraft(aiAssist);
  }, [aiAssist]);

  const anthropicStatus = publicCredentialStatus(anthropic ?? { service: "anthropic" });
  const openaiStatus = publicCredentialStatus(openai ?? { service: "openai" });
  const primaryConfigured = draft.primaryProvider === "openai"
    ? openaiStatus.configured
    : anthropicStatus.configured;
  const ready = aiAssistReady({ ...draft, enabled: draft.enabled }, primaryConfigured);

  async function persist(next: AiAssistSettings) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await saveAiAssist(next);
      setDraft(next);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save AI Assist settings");
    } finally {
      setBusy(false);
    }
  }

  const fieldStyle: React.CSSProperties = {
    fontFamily: "var(--font-sans)",
    fontSize: "0.8125rem",
    padding: "7px 10px",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    background: "var(--input-background)",
    color: "var(--foreground)",
    outline: "none",
    width: "100%",
  };

  return (
    <section>
      <div className="mb-4">
        <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-foreground)", margin: "0 0 2px" }}>
          AI Assist
        </h2>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
          Optional documentation drafts from OpenAI or Claude. Edit mode stays unchanged until this is enabled and the primary provider has a saved key.
        </p>
      </div>

      <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", background: "var(--card)" }}>
        <div className="flex items-start gap-4 p-5" style={{ borderBottom: "1px solid var(--border)" }}>
          <div
            style={{ width: "40px", height: "40px", borderRadius: "10px", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "var(--muted)" }}
          >
            <Sparkles size={18} style={{ color: "var(--primary)" }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="flex items-center gap-2 mb-1">
              <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.9375rem", fontWeight: 600, color: "var(--foreground)" }}>
                Documentation assist
              </span>
              <span style={{
                fontFamily: "var(--font-mono)", fontSize: "0.5625rem", fontWeight: 700,
                textTransform: "uppercase", letterSpacing: "0.05em",
                padding: "2px 6px", borderRadius: "99px",
                background: ready ? "var(--success-muted)" : "var(--muted)",
                color: ready ? "var(--success-foreground)" : "var(--muted-foreground)",
              }}>
                {ready ? "Ready" : draft.enabled ? "Needs a key" : "Off"}
              </span>
            </div>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0, lineHeight: 1.5 }}>
              Primary provider: {providerLabel(draft.primaryProvider)}. Keys stay write-only; this page only shows configured status.
            </p>
          </div>
          <label className="flex items-center gap-2" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--foreground)", flexShrink: 0 }}>
            <input
              type="checkbox"
              checked={draft.enabled}
              disabled={!loaded || busy}
              onChange={e => {
                const next = { ...draft, enabled: e.target.checked };
                setDraft(next);
                void persist(next);
              }}
            />
            Enable AI assist
          </label>
        </div>

        <div className="grid gap-4 p-5" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
              Primary provider
            </span>
            <select
              value={draft.primaryProvider}
              disabled={busy}
              onChange={e => setDraft(d => ({ ...d, primaryProvider: e.target.value as AiProvider }))}
              style={fieldStyle}
            >
              <option value="anthropic">Claude (Anthropic)</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>
          <div>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 6px" }}>
              Primary key
            </p>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: 0 }}>
              {primaryConfigured ? "Configured" : "Not configured"}
              {primaryConfigured && (draft.primaryProvider === "openai" ? openaiStatus.updated_at : anthropicStatus.updated_at)
                ? ` · Updated ${(draft.primaryProvider === "openai" ? openaiStatus.updated_at : anthropicStatus.updated_at).slice(0, 10)}`
                : ""}
            </p>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
              OpenAI model
            </span>
            <input
              list="ai-openai-models"
              value={draft.openaiModel}
              disabled={busy}
              onChange={e => setDraft(d => ({ ...d, openaiModel: e.target.value }))}
              style={{ ...fieldStyle, fontFamily: "var(--font-mono)" }}
            />
            <datalist id="ai-openai-models">
              {OPENAI_MODEL_CHOICES.map(model => <option key={model} value={model} />)}
            </datalist>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
              OpenAI key: {openaiStatus.configured ? "Configured" : "Not configured"}
            </span>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", fontWeight: 600, color: "var(--foreground)" }}>
              Claude model
            </span>
            <input
              list="ai-anthropic-models"
              value={draft.anthropicModel}
              disabled={busy}
              onChange={e => setDraft(d => ({ ...d, anthropicModel: e.target.value }))}
              style={{ ...fieldStyle, fontFamily: "var(--font-mono)" }}
            />
            <datalist id="ai-anthropic-models">
              {ANTHROPIC_MODEL_CHOICES.map(model => <option key={model} value={model} />)}
            </datalist>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
              Claude key: {anthropicStatus.configured ? "Configured" : "Not configured"}
            </span>
          </label>
        </div>

        <div className="flex items-center gap-2 px-5 py-4" style={{ background: "var(--muted)", borderTop: "1px solid var(--border)" }}>
          <button
            type="button"
            onClick={() => void persist(draft)}
            disabled={busy}
            style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--primary-foreground)", background: busy ? "var(--muted-foreground)" : "var(--primary)", border: "none", borderRadius: "var(--radius)", cursor: busy ? "default" : "pointer", padding: "7px 16px" }}
          >
            {busy ? "Saving…" : "Save AI settings"}
          </button>
          {saved && !error && (
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--success-foreground)" }}>
              Saved. Edit mode uses these settings after the next status check.
            </span>
          )}
          {error && (
            <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--danger-foreground)" }}>
              {error}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
