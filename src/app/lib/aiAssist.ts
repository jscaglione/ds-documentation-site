/**
 * Non-secret AI Assist settings and the preview/apply helpers.
 * API keys never pass through this module — only configured flags and last4.
 */

export type AiProvider = "openai" | "anthropic";

export const AI_ASSIST_SETTING_KEYS = {
  enabled: "ai_assist_enabled",
  primaryProvider: "ai_primary_provider",
  openaiModel: "ai_openai_model",
  anthropicModel: "ai_anthropic_model",
} as const;

export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5";

export const OPENAI_MODEL_CHOICES = ["gpt-4.1-mini", "gpt-4o-mini", "gpt-4.1", "gpt-4o"] as const;
export const ANTHROPIC_MODEL_CHOICES = [
  "claude-sonnet-4-5",
  "claude-3-5-sonnet-latest",
  "claude-opus-5",
] as const;

export const AI_SECTION_IDS = ["overview", "usageGuidelines", "accessibilityNotes"] as const;
export type AiSectionId = (typeof AI_SECTION_IDS)[number];

export const AI_SECTION_LABELS: Record<AiSectionId, string> = {
  overview: "Overview",
  usageGuidelines: "Usage guidelines",
  accessibilityNotes: "Accessibility notes",
};

export interface AiAssistSettings {
  enabled: boolean;
  primaryProvider: AiProvider;
  openaiModel: string;
  anthropicModel: string;
}

export const DEFAULT_AI_ASSIST_SETTINGS: AiAssistSettings = {
  enabled: false,
  primaryProvider: "anthropic",
  openaiModel: DEFAULT_OPENAI_MODEL,
  anthropicModel: DEFAULT_ANTHROPIC_MODEL,
};

export interface AiAssistStatus {
  enabled: boolean;
  provider: AiProvider;
  model: string;
  configured: boolean;
  ready: boolean;
}

export interface CredentialPublicStatus {
  service: string;
  last4: string;
  configured: boolean;
  updated_at: string;
}

export interface GeneratedDocCopy {
  overview: string;
  usageGuidelines: string;
  accessibilityNotes: string;
  guidelines: string;
  provider: AiProvider;
  model: string;
}

export type ApplyMode = "replace" | "append";

const PLACEHOLDER_COPY = new Set([
  "",
  "Imported from Figma. This page has no overview yet.",
  "No usage notes yet.",
  "This page was created in edit mode. Switch to edit mode to add a description and content.",
  "Content area — switch to Edit mode to add sections and body copy.",
  "Write the documentation for this page.",
  "Click to write an overview of this component…",
  "• When to use: …\n• When not to use: …\n• Accessibility: …",
]);

export function isAiProvider(value: unknown): value is AiProvider {
  return value === "openai" || value === "anthropic";
}

export function providerLabel(provider: AiProvider): string {
  return provider === "openai" ? "OpenAI" : "Claude";
}

export function defaultModelFor(provider: AiProvider): string {
  return provider === "openai" ? DEFAULT_OPENAI_MODEL : DEFAULT_ANTHROPIC_MODEL;
}

export function sanitizeModel(value: string | null | undefined, provider: AiProvider): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed.length > 80 || /[\s"'\\]/.test(trimmed)) {
    return defaultModelFor(provider);
  }
  return trimmed;
}

export function parseEnabledFlag(value: string | null | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "true";
}

export function parseAiAssistSettings(
  rows: Record<string, string | null | undefined>,
): AiAssistSettings {
  const rawProvider = rows[AI_ASSIST_SETTING_KEYS.primaryProvider];
  const provider = isAiProvider(rawProvider)
    ? rawProvider
    : DEFAULT_AI_ASSIST_SETTINGS.primaryProvider;
  return {
    enabled: parseEnabledFlag(rows[AI_ASSIST_SETTING_KEYS.enabled]),
    primaryProvider: provider,
    openaiModel: sanitizeModel(rows[AI_ASSIST_SETTING_KEYS.openaiModel], "openai"),
    anthropicModel: sanitizeModel(rows[AI_ASSIST_SETTING_KEYS.anthropicModel], "anthropic"),
  };
}

export function serializeAiAssistSettings(settings: AiAssistSettings): Record<string, string> {
  return {
    [AI_ASSIST_SETTING_KEYS.enabled]: settings.enabled ? "true" : "false",
    [AI_ASSIST_SETTING_KEYS.primaryProvider]: settings.primaryProvider,
    [AI_ASSIST_SETTING_KEYS.openaiModel]: sanitizeModel(settings.openaiModel, "openai"),
    [AI_ASSIST_SETTING_KEYS.anthropicModel]: sanitizeModel(settings.anthropicModel, "anthropic"),
  };
}

export function primaryModel(settings: AiAssistSettings): string {
  return settings.primaryProvider === "openai" ? settings.openaiModel : settings.anthropicModel;
}

export function aiAssistReady(settings: AiAssistSettings, primaryConfigured: boolean): boolean {
  return settings.enabled === true && primaryConfigured === true;
}

/** Drop any accidental secret field before status reaches the UI. */
export function publicCredentialStatus(row: {
  service?: string;
  last4?: string;
  configured?: boolean;
  updated_at?: string;
  secret?: unknown;
}): CredentialPublicStatus {
  return {
    service: row.service ?? "",
    last4: typeof row.last4 === "string" ? row.last4.slice(-4) : "",
    configured: row.configured === true,
    updated_at: row.updated_at ?? "",
  };
}

export function credentialLooksLeaked(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (typeof record.secret === "string" && record.secret.length > 0) return true;
  const json = JSON.stringify(value);
  return /sk-ant-|sk-[a-zA-Z0-9]{10,}|figd_/.test(json);
}

export function isPlaceholderCopy(text: string): boolean {
  return PLACEHOLDER_COPY.has(text.trim());
}

export function existingNeedsApplyChoice(existing: string): boolean {
  const trimmed = existing.trim();
  return trimmed.length > 0 && !isPlaceholderCopy(trimmed);
}

export function applyGeneratedCopy(existing: string, generated: string, mode: ApplyMode): string {
  const next = generated.trim();
  if (!next) return existing;
  if (mode === "replace" || !existingNeedsApplyChoice(existing)) return next;
  const current = existing.trimEnd();
  return `${current}\n\n${next}`;
}

export function emptyGeneratedCopy(): Pick<GeneratedDocCopy, "overview" | "usageGuidelines" | "accessibilityNotes"> {
  return { overview: "", usageGuidelines: "", accessibilityNotes: "" };
}

export function selectedGeneratedCopy(
  copy: Pick<GeneratedDocCopy, "overview" | "usageGuidelines" | "accessibilityNotes">,
  sections: AiSectionId[],
): Partial<Record<AiSectionId, string>> {
  const selected: Partial<Record<AiSectionId, string>> = {};
  for (const id of sections) {
    const value = copy[id]?.trim() ?? "";
    if (value) selected[id] = value;
  }
  return selected;
}
