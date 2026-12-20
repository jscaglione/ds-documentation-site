/**
 * Prompt, parse, and provider calls for documentation generation.
 * The Edge Function copy lives at supabase/functions/_shared/aiGenerate.ts.
 * Keep the two files identical.
 */

export type AiProvider = "openai" | "anthropic";

export interface ComponentPropInput {
  name: string;
  type: string;
  defaultValue?: string;
  options?: string[];
}

export interface GenerateDocRequest {
  pageTitle?: string;
  designSystem?: string;
  section?: string;
  existingCopy?: Record<string, string>;
  props?: ComponentPropInput[];
  figma?: {
    nodeName?: string;
    nodeType?: string;
    nodeDescription?: string;
    componentProps?: ComponentPropInput[];
  };
  targetSections?: string[];
  extraInstructions?: string;
  nodeName?: string;
  nodeType?: string;
  nodeDescription?: string;
  componentProps?: ComponentPropInput[];
}

export interface GeneratedDocCopy {
  overview: string;
  usageGuidelines: string;
  accessibilityNotes: string;
}

export interface ProviderCallInput {
  apiKey: string;
  model: string;
  prompt: string;
  fetchImpl?: typeof fetch;
}

const SECTION_IDS = ["overview", "usageGuidelines", "accessibilityNotes"] as const;

export function normalizeTargetSections(value: unknown): Array<(typeof SECTION_IDS)[number]> {
  if (!Array.isArray(value) || value.length === 0) return [...SECTION_IDS];
  const allowed = new Set<string>(SECTION_IDS);
  const picked = value.filter((item): item is (typeof SECTION_IDS)[number] =>
    typeof item === "string" && allowed.has(item),
  );
  return picked.length ? picked : [...SECTION_IDS];
}

export function requestHasContext(body: GenerateDocRequest): boolean {
  return Boolean(
    body.pageTitle?.trim()
    || body.nodeName?.trim()
    || body.figma?.nodeName?.trim(),
  );
}

function propsText(props: ComponentPropInput[] | undefined): string {
  if (!props?.length) return "No configurable properties";
  return props
    .map(p =>
      `- ${p.name} (${(p.type || "unknown").toLowerCase()}${
        p.options?.length ? `: ${p.options.join(", ")}` : ""
      })`,
    )
    .join("\n");
}

export function buildDocumentationPrompt(body: GenerateDocRequest): string {
  const title = (body.pageTitle || body.nodeName || body.figma?.nodeName || "Untitled page").trim();
  const sections = normalizeTargetSections(body.targetSections);
  const props = body.props ?? body.componentProps ?? body.figma?.componentProps;
  const existing = body.existingCopy && Object.keys(body.existingCopy).length
    ? Object.entries(body.existingCopy)
        .map(([key, value]) => `- ${key}: ${value}`)
        .join("\n")
    : "None";
  const figmaBits = [
    body.figma?.nodeName || body.nodeName
      ? `Figma node: ${body.figma?.nodeName || body.nodeName}`
      : "",
    body.figma?.nodeType || body.nodeType
      ? `Figma type: ${((body.figma?.nodeType || body.nodeType) ?? "").replace(/_/g, " ").toLowerCase()}`
      : "",
    body.figma?.nodeDescription || body.nodeDescription
      ? `Figma description: ${body.figma?.nodeDescription || body.nodeDescription}`
      : "",
  ].filter(Boolean).join("\n");

  return `You are a design system documentation writer. Generate concise, professional documentation copy.

Page title: ${title}
${body.designSystem ? `Design system: ${body.designSystem}` : ""}
${body.section ? `Section: ${body.section}` : ""}
${figmaBits}
Component properties:
${propsText(props)}

Existing copy:
${existing}

Write only these sections: ${sections.join(", ")}.
${body.extraInstructions?.trim() ? `Extra instructions: ${body.extraInstructions.trim()}` : ""}

Respond with a JSON object only, no markdown fences:
{
  "overview": "2-3 sentences, or empty string if not requested",
  "usageGuidelines": "4-6 bullet points, each starting with • , or empty string if not requested",
  "accessibilityNotes": "2-4 accessibility notes, or empty string if not requested"
}`;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function asCopyString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseDocumentationCopy(text: string): GeneratedDocCopy {
  const json = extractJsonObject(text);
  if (json) {
    const usage = asCopyString(json.usageGuidelines) || asCopyString(json.guidelines);
    return {
      overview: asCopyString(json.overview),
      usageGuidelines: usage,
      accessibilityNotes: asCopyString(json.accessibilityNotes),
    };
  }

  const overview = text.match(/OVERVIEW\n([\s\S]+?)(?=\nGUIDELINES|\nACCESSIBILITY|$)/)?.[1]?.trim() ?? "";
  const guidelines = text.match(/GUIDELINES\n([\s\S]+?)(?=\nACCESSIBILITY|$)/)?.[1]?.trim() ?? "";
  const accessibility = text.match(/ACCESSIBILITY(?: NOTES)?\n([\s\S]+)/)?.[1]?.trim() ?? "";
  if (overview || guidelines || accessibility) {
    return { overview, usageGuidelines: guidelines, accessibilityNotes: accessibility };
  }

  const fallback = text.trim();
  return {
    overview: fallback.split("\n\n")[0] ?? fallback,
    usageGuidelines: "",
    accessibilityNotes: "",
  };
}

export function providerErrorMessage(
  provider: AiProvider,
  status: number,
  body: string,
): string {
  const label = provider === "openai" ? "OpenAI" : "Claude";
  let detail = "";
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    detail = body.trim().slice(0, 240);
  }
  if (status === 401 || status === 403) {
    return `${label} rejected the saved API key. Update the key in Settings.`;
  }
  if (status === 429) {
    return `${label} rate-limited the request. Try again shortly.`;
  }
  if (detail) return `${label} could not generate documentation: ${detail}`;
  return `${label} could not generate documentation (HTTP ${status}).`;
}

function readOpenAiText(payload: unknown): string {
  const data = payload as {
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map(part => part.text ?? "").join("").trim();
  }
  return "";
}

function readAnthropicText(payload: unknown): { text: string; stopReason?: string } {
  const data = payload as {
    stop_reason?: string;
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (data.content ?? [])
    .filter(block => block.type === "text" && typeof block.text === "string")
    .map(block => block.text ?? "")
    .join("")
    .trim();
  return { text, stopReason: data.stop_reason };
}

export async function callOpenAi(input: ProviderCallInput): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You write design-system documentation and reply with JSON only." },
        { role: "user", content: input.prompt },
      ],
    }),
  });
  const raw = await response.text();
  if (!response.ok) {
    throw Object.assign(new Error(providerErrorMessage("openai", response.status, raw)), {
      status: response.status,
    });
  }
  let payload: unknown = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("OpenAI returned a response that could not be read.");
  }
  const text = readOpenAiText(payload);
  if (!text) throw new Error("OpenAI returned an empty documentation draft.");
  return text;
}

export async function callAnthropic(input: ProviderCallInput): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": input.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: 4096,
      messages: [{ role: "user", content: input.prompt }],
    }),
  });
  const raw = await response.text();
  if (!response.ok) {
    throw Object.assign(new Error(providerErrorMessage("anthropic", response.status, raw)), {
      status: response.status,
    });
  }
  let payload: unknown = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("Claude returned a response that could not be read.");
  }
  const { text, stopReason } = readAnthropicText(payload);
  if (stopReason === "refusal") {
    throw Object.assign(new Error("Claude declined to generate documentation for this page."), {
      status: 422,
    });
  }
  if (!text) throw new Error("Claude returned an empty documentation draft.");
  return text;
}

export async function generateDocumentationCopy(
  provider: AiProvider,
  input: ProviderCallInput,
): Promise<GeneratedDocCopy> {
  const text = provider === "openai" ? await callOpenAi(input) : await callAnthropic(input);
  return parseDocumentationCopy(text);
}
