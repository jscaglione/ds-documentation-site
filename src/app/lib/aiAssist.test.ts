import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_ASSIST_SETTINGS,
  aiAssistReady,
  applyGeneratedCopy,
  credentialLooksLeaked,
  existingNeedsApplyChoice,
  parseAiAssistSettings,
  primaryModel,
  publicCredentialStatus,
  serializeAiAssistSettings,
} from "./aiAssist";

describe("AI Assist settings", () => {
  it("defaults to off with Claude as the primary provider", () => {
    expect(parseAiAssistSettings({})).toEqual(DEFAULT_AI_ASSIST_SETTINGS);
    expect(aiAssistReady(DEFAULT_AI_ASSIST_SETTINGS, true)).toBe(false);
  });

  it("reads the enable flag, primary provider, and models", () => {
    const settings = parseAiAssistSettings({
      ai_assist_enabled: "true",
      ai_primary_provider: "openai",
      ai_openai_model: "gpt-4o-mini",
      ai_anthropic_model: "claude-3-5-sonnet-latest",
    });
    expect(settings).toEqual({
      enabled: true,
      primaryProvider: "openai",
      openaiModel: "gpt-4o-mini",
      anthropicModel: "claude-3-5-sonnet-latest",
    });
    expect(primaryModel(settings)).toBe("gpt-4o-mini");
    expect(aiAssistReady(settings, true)).toBe(true);
    expect(aiAssistReady(settings, false)).toBe(false);
  });

  it("falls back to default models when a saved model is blank or unsafe", () => {
    const settings = parseAiAssistSettings({
      ai_primary_provider: "openai",
      ai_openai_model: "gpt 4",
      ai_anthropic_model: "",
    });
    expect(settings.openaiModel).toBe("gpt-4.1-mini");
    expect(settings.anthropicModel).toBe("claude-sonnet-4-5");
  });

  it("serializes only non-secret setting keys", () => {
    const rows = serializeAiAssistSettings({
      enabled: true,
      primaryProvider: "anthropic",
      openaiModel: "gpt-4.1-mini",
      anthropicModel: "claude-sonnet-4-5",
    });
    expect(rows).toEqual({
      ai_assist_enabled: "true",
      ai_primary_provider: "anthropic",
      ai_openai_model: "gpt-4.1-mini",
      ai_anthropic_model: "claude-sonnet-4-5",
    });
    expect(JSON.stringify(rows)).not.toMatch(/sk-|secret/i);
  });
});

describe("configured status without secret leakage", () => {
  it("keeps last4 and configured, and drops a secret field", () => {
    const status = publicCredentialStatus({
      service: "openai",
      last4: "9xyz",
      configured: true,
      updated_at: "2026-12-20T00:00:00Z",
      secret: "sk-live-should-never-leak",
    });
    expect(status).toEqual({
      service: "openai",
      last4: "9xyz",
      configured: true,
      updated_at: "2026-12-20T00:00:00Z",
    });
    expect(credentialLooksLeaked(status)).toBe(false);
    expect(credentialLooksLeaked({ secret: "sk-live-should-never-leak" })).toBe(true);
  });
});

describe("preview apply flow", () => {
  it("treats placeholder copy as empty so insert can replace it", () => {
    expect(existingNeedsApplyChoice("")).toBe(false);
    expect(existingNeedsApplyChoice("No usage notes yet.")).toBe(false);
    expect(existingNeedsApplyChoice("Buttons trigger an action.")).toBe(true);
  });

  it("appends instead of replacing when existing copy is present", () => {
    expect(applyGeneratedCopy("Keep this.", "New overview.", "append")).toBe("Keep this.\n\nNew overview.");
    expect(applyGeneratedCopy("Keep this.", "New overview.", "replace")).toBe("New overview.");
    expect(applyGeneratedCopy("No usage notes yet.", "Use it for the main action.", "append")).toBe(
      "Use it for the main action.",
    );
  });
});
