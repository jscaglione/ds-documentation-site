/** Non-secret AI Assist settings stored in site_settings. */

export type AiProvider = "openai" | "anthropic";

export const AI_SETTING_KEYS = [
  "ai_assist_enabled",
  "ai_primary_provider",
  "ai_openai_model",
  "ai_anthropic_model",
] as const;

export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5";

export interface AiAssistSettings {
  enabled: boolean;
  primaryProvider: AiProvider;
  openaiModel: string;
  anthropicModel: string;
}

function sanitizeModel(value: string | null | undefined, provider: AiProvider): string {
  const trimmed = (value ?? "").trim();
  const fallback = provider === "openai" ? DEFAULT_OPENAI_MODEL : DEFAULT_ANTHROPIC_MODEL;
  if (!trimmed || trimmed.length > 80 || /[\s"'\\]/.test(trimmed)) return fallback;
  return trimmed;
}

export function parseAiAssistSettings(
  rows: Record<string, string | null | undefined>,
): AiAssistSettings {
  const provider = rows.ai_primary_provider === "openai" ? "openai" : "anthropic";
  return {
    enabled: (rows.ai_assist_enabled ?? "").trim().toLowerCase() === "true",
    primaryProvider: provider,
    openaiModel: sanitizeModel(rows.ai_openai_model, "openai"),
    anthropicModel: sanitizeModel(rows.ai_anthropic_model, "anthropic"),
  };
}

export function primaryModel(settings: AiAssistSettings): string {
  return settings.primaryProvider === "openai" ? settings.openaiModel : settings.anthropicModel;
}
