import { describe, expect, it, vi } from "vitest";
import {
  buildDocumentationPrompt,
  callAnthropic,
  callOpenAi,
  generateDocumentationCopy,
  parseDocumentationCopy,
  providerErrorMessage,
  requestHasContext,
} from "./aiGenerate";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("documentation prompt and parse", () => {
  it("requires a page title or Figma node name", () => {
    expect(requestHasContext({})).toBe(false);
    expect(requestHasContext({ pageTitle: "Button" })).toBe(true);
    expect(requestHasContext({ nodeName: "Button" })).toBe(true);
  });

  it("includes page context and extra instructions", () => {
    const prompt = buildDocumentationPrompt({
      pageTitle: "Button",
      designSystem: "Web",
      section: "Components",
      existingCopy: { Overview: "Triggers an action." },
      targetSections: ["overview", "accessibilityNotes"],
      extraInstructions: "Keep it short.",
      componentProps: [{ name: "variant", type: "VARIANT", options: ["primary"] }],
    });
    expect(prompt).toContain("Page title: Button");
    expect(prompt).toContain("Design system: Web");
    expect(prompt).toContain("Keep it short.");
    expect(prompt).toContain("overview, accessibilityNotes");
    expect(prompt).toContain("variant");
  });

  it("parses JSON copy and the legacy overview/guidelines format", () => {
    expect(parseDocumentationCopy(JSON.stringify({
      overview: "A button.",
      usageGuidelines: "• Use for actions.",
      accessibilityNotes: "Needs a name.",
    }))).toEqual({
      overview: "A button.",
      usageGuidelines: "• Use for actions.",
      accessibilityNotes: "Needs a name.",
    });
    expect(parseDocumentationCopy("OVERVIEW\nA button.\nGUIDELINES\n• Use for actions.")).toEqual({
      overview: "A button.",
      usageGuidelines: "• Use for actions.",
      accessibilityNotes: "",
    });
  });
});

describe("OpenAI generation", () => {
  it("posts chat completions with the server model and parses the draft", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://api.openai.com/v1/chat/completions");
      expect(init?.headers).toMatchObject({ Authorization: "Bearer test-openai-key" });
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe("gpt-4.1-mini");
      expect(JSON.stringify(body)).not.toContain("test-openai-key");
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({
          overview: "OpenAI overview",
          usageGuidelines: "• OpenAI usage",
          accessibilityNotes: "OpenAI a11y",
        }) } }],
      });
    }) as unknown as typeof fetch;

    const copy = await generateDocumentationCopy("openai", {
      apiKey: "test-openai-key",
      model: "gpt-4.1-mini",
      prompt: "Write docs",
      fetchImpl,
    });
    expect(copy.overview).toBe("OpenAI overview");
    expect(copy.usageGuidelines).toBe("• OpenAI usage");
  });

  it("maps an OpenAI auth failure without echoing the key", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: "invalid api key" } }, 401)) as unknown as typeof fetch;
    await expect(callOpenAi({
      apiKey: "test-openai-key",
      model: "gpt-4.1-mini",
      prompt: "Write docs",
      fetchImpl,
    })).rejects.toThrow("OpenAI rejected the saved API key");
    expect(providerErrorMessage("openai", 401, "{}")).not.toContain("test-openai-key");
  });
});

describe("Claude generation", () => {
  it("posts Anthropic messages and reads the text block", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://api.anthropic.com/v1/messages");
      expect(init?.headers).toMatchObject({ "x-api-key": "test-claude-key" });
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe("claude-sonnet-4-5");
      return jsonResponse({
        content: [
          { type: "thinking", text: "hidden" },
          { type: "text", text: JSON.stringify({
            overview: "Claude overview",
            usageGuidelines: "• Claude usage",
            accessibilityNotes: "Claude a11y",
          }) },
        ],
      });
    }) as unknown as typeof fetch;

    const copy = await generateDocumentationCopy("anthropic", {
      apiKey: "test-claude-key",
      model: "claude-sonnet-4-5",
      prompt: "Write docs",
      fetchImpl,
    });
    expect(copy).toEqual({
      overview: "Claude overview",
      usageGuidelines: "• Claude usage",
      accessibilityNotes: "Claude a11y",
    });
  });

  it("surfaces a Claude refusal and a provider error", async () => {
    const refusal = vi.fn(async () => jsonResponse({
      stop_reason: "refusal",
      content: [{ type: "text", text: "" }],
    })) as unknown as typeof fetch;
    await expect(callAnthropic({
      apiKey: "test-claude-key",
      model: "claude-sonnet-4-5",
      prompt: "Write docs",
      fetchImpl: refusal,
    })).rejects.toThrow("Claude declined");

    const failed = vi.fn(async () => jsonResponse({ error: { message: "overloaded" } }, 529)) as unknown as typeof fetch;
    await expect(callAnthropic({
      apiKey: "test-claude-key",
      model: "claude-sonnet-4-5",
      prompt: "Write docs",
      fetchImpl: failed,
    })).rejects.toThrow("Claude could not generate documentation: overloaded");
  });
});
