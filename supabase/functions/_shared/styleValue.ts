// Read a Figma style node into the design_tokens.value shape the docs pages render.
// An identical copy lives at supabase/functions/_shared/styleValue.ts.
// Node reads are batched. A 429 returns the values already parsed and the ids still waiting.

import { figmaApiError } from "./figmaApiError.ts";
import { FigmaRequestError } from "./discover.ts";

export interface StyleValue {
  figmaNodeId: string;
  description: string;
  hex?: string;
  fills?: Record<string, unknown>[];
  fillKind?: "solid" | "gradient" | "image" | "mixed" | "none";
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: string;
  lineHeight?: string;
  letterSpacing?: string;
  textCase?: string;
  effects?: Record<string, unknown>[];
}

export interface StyleNodeSpec {
  nodeId: string;
  description: string;
  tokenType: string;
}

export interface StyleValueRead {
  values: StyleValue[];
  missingNodeIds: string[];
  rateLimited: { retryAfter: string | null; remainingNodeIds: string[] } | null;
}

const NODE_BATCH = 20;

const STYLE_FIELDS = [
  "hex",
  "fills",
  "fillKind",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "textCase",
  "effects",
] as const;

export function styleValueFromNode(
  nodeId: string,
  description: string,
  document: unknown,
  tokenType: string,
): StyleValue {
  const value: StyleValue = { figmaNodeId: nodeId, description };
  const node = asRecord(document);
  if (!node) return value;
  if (tokenType === "color") Object.assign(value, colorValue(node));
  if (tokenType === "typography") Object.assign(value, typeValue(node));
  if (tokenType === "effect") Object.assign(value, effectValue(node));
  return value;
}

/** Stable comparison of the paint, type, and effect fields. Identity and description are ignored. */
export function styleValueKey(value: unknown): string {
  const row = asRecord(value);
  const picked: Record<string, unknown> = {};
  if (!row) return "{}";
  for (const field of STYLE_FIELDS) {
    if (row[field] != null && row[field] !== "") picked[field] = row[field];
  }
  return JSON.stringify(picked);
}

export function styleValueSummary(value: unknown): string {
  const row = asRecord(value);
  if (!row) return "No value";
  if (typeof row.hex === "string" && row.hex) return row.hex;
  if (row.fillKind === "gradient") return "Gradient";
  if (row.fillKind === "image") return "Image fill";
  if (row.fillKind === "mixed" && typeof row.hex !== "string") return "Mixed fill";
  if (row.fontFamily || row.fontSize || row.fontWeight || row.lineHeight) {
    const size = typeof row.fontSize === "number" ? `${trim(row.fontSize)}px` : text(row.fontSize);
    return [text(row.fontFamily), size, text(row.fontWeight) || (typeof row.fontWeight === "number" ? String(row.fontWeight) : ""), text(row.lineHeight)]
      .filter(Boolean)
      .join(" · ");
  }
  if (Array.isArray(row.effects) && row.effects.length > 0) {
    return `${row.effects.length} effect${row.effects.length === 1 ? "" : "s"}`;
  }
  if (typeof row.description === "string" && row.description.trim()) return row.description.trim();
  return "No value";
}

export async function fetchStyleNodeValues(
  fileKey: string,
  specs: StyleNodeSpec[],
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<StyleValueRead> {
  const unique = dedupe(specs);
  const values: StyleValue[] = [];
  const missingNodeIds: string[] = [];
  for (let i = 0; i < unique.length; i += NODE_BATCH) {
    const batch = unique.slice(i, i + NODE_BATCH);
    const ids = batch.map(spec => encodeURIComponent(spec.nodeId)).join(",");
    const res = await fetchImpl(
      `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/nodes?ids=${ids}`,
      { headers: { "X-Figma-Token": token } },
    );
    const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), "file");
    if (mapped?.status === 429) {
      void res.body?.cancel();
      return {
        values,
        missingNodeIds,
        rateLimited: { retryAfter: mapped.retryAfter, remainingNodeIds: unique.slice(i).map(spec => spec.nodeId) },
      };
    }
    if (mapped || !res.ok) {
      void res.body?.cancel();
      if (mapped) throw new FigmaRequestError(mapped.status, mapped.message, mapped.retryAfter);
      throw new FigmaRequestError(502, `Figma API error ${res.status}`, null);
    }
    const body = await res.json() as { nodes?: Record<string, { document?: unknown } | null> };
    const returned = body.nodes ?? {};
    for (const spec of batch) {
      const document = asRecord(returned[spec.nodeId]?.document);
      if (!document) {
        missingNodeIds.push(spec.nodeId);
        continue;
      }
      const description = text(document.description) || spec.description;
      values.push(styleValueFromNode(spec.nodeId, description, document, spec.tokenType));
    }
  }
  return { values, missingNodeIds, rateLimited: null };
}

function colorValue(node: Record<string, unknown>): Partial<StyleValue> {
  const paints = (Array.isArray(node.fills) ? node.fills : []).map(asRecord).filter((paint): paint is Record<string, unknown> => Boolean(paint));
  const visible = paints.filter(paint => paint.visible !== false);
  const solid = visible.find(paint => text(paint.type).toUpperCase() === "SOLID");
  const gradient = visible.some(paint => text(paint.type).toUpperCase().startsWith("GRADIENT"));
  const image = visible.some(paint => text(paint.type).toUpperCase() === "IMAGE");
  const hex = solid ? paintHex(solid) : null;
  let fillKind: StyleValue["fillKind"] = "none";
  if (hex && (gradient || image)) fillKind = "mixed";
  else if (hex) fillKind = "solid";
  else if (gradient) fillKind = "gradient";
  else if (image) fillKind = "image";
  return {
    fillKind,
    ...(hex ? { hex } : {}),
    ...(paints.length > 0 ? { fills: paints.map(compactFill) } : {}),
  };
}

function typeValue(node: Record<string, unknown>): Partial<StyleValue> {
  const style = asRecord(node.style) ?? {};
  const fontFamily = text(style.fontFamily);
  const fontSize = num(style.fontSize);
  const fontWeight = num(style.fontWeight);
  const fontStyle = text(style.fontStyle) || (style.italic === true ? "Italic" : "");
  const lineHeight = formatLineHeight(style);
  const letterSpacing = formatLetterSpacing(style);
  const textCase = formatTextCase(style.textCase);
  return {
    ...(fontFamily ? { fontFamily } : {}),
    ...(fontSize != null ? { fontSize } : {}),
    ...(fontWeight != null ? { fontWeight } : {}),
    ...(fontStyle ? { fontStyle } : {}),
    ...(lineHeight ? { lineHeight } : {}),
    ...(letterSpacing ? { letterSpacing } : {}),
    ...(textCase ? { textCase } : {}),
  };
}

function effectValue(node: Record<string, unknown>): Partial<StyleValue> {
  const effects = (Array.isArray(node.effects) ? node.effects : [])
    .map(asRecord)
    .filter((effect): effect is Record<string, unknown> => Boolean(effect) && effect?.visible !== false)
    .map(compactEffect);
  return effects.length > 0 ? { effects } : {};
}

function compactFill(paint: Record<string, unknown>): Record<string, unknown> {
  const color = asRecord(paint.color);
  return {
    type: text(paint.type) || "UNKNOWN",
    ...(paint.visible === false ? { visible: false } : {}),
    ...(typeof paint.opacity === "number" ? { opacity: paint.opacity } : {}),
    ...(color ? { color } : {}),
  };
}

function compactEffect(effect: Record<string, unknown>): Record<string, unknown> {
  const offset = asRecord(effect.offset);
  const color = asRecord(effect.color);
  return {
    type: text(effect.type) || "EFFECT",
    ...(num(effect.radius) != null ? { radius: effect.radius } : {}),
    ...(num(effect.spread) != null ? { spread: effect.spread } : {}),
    ...(offset ? { offset: { x: num(offset.x) ?? 0, y: num(offset.y) ?? 0 } } : {}),
    ...(color ? { color } : {}),
  };
}

function paintHex(paint: Record<string, unknown>): string | null {
  const color = asRecord(paint.color);
  if (!color || typeof color.r !== "number" || typeof color.g !== "number" || typeof color.b !== "number") return null;
  const red = channel(color.r);
  const green = channel(color.g);
  const blue = channel(color.b);
  const colorAlpha = typeof color.a === "number" ? (color.a > 1 ? color.a / 255 : color.a) : 1;
  const opacity = typeof paint.opacity === "number" ? paint.opacity : 1;
  const alpha = Math.max(0, Math.min(1, colorAlpha * opacity));
  const hex = `#${byte(red)}${byte(green)}${byte(blue)}`.toUpperCase();
  return alpha >= 0.999 ? hex : `${hex}${byte(Math.round(alpha * 255))}`;
}

function formatLineHeight(style: Record<string, unknown>): string {
  const unit = text(style.lineHeightUnit);
  if (unit === "FONT_SIZE_%" || unit === "INTRINSIC_%") {
    const percent = num(style.lineHeightPercent ?? style.lineHeightPercentFontSize);
    if (percent != null) return `${trim(percent)}%`;
  }
  const pixels = num(style.lineHeightPx);
  if (pixels != null && pixels > 0) return `${trim(pixels)}px`;
  return "";
}

function formatLetterSpacing(style: Record<string, unknown>): string {
  const spacing = num(style.letterSpacing);
  if (spacing == null) return "";
  return text(style.letterSpacingUnit) === "PERCENT" ? `${trim(spacing)}%` : `${trim(spacing)}px`;
}

function formatTextCase(value: unknown): string {
  const textCase = text(value).toUpperCase();
  if (!textCase || textCase === "ORIGINAL") return "";
  return textCase;
}

function dedupe(specs: StyleNodeSpec[]): StyleNodeSpec[] {
  const out: StyleNodeSpec[] = [];
  const seen = new Set<string>();
  for (const spec of specs) {
    const nodeId = spec.nodeId.trim();
    if (!nodeId || seen.has(nodeId)) continue;
    seen.add(nodeId);
    out.push({ ...spec, nodeId });
  }
  return out;
}

function channel(value: number): number {
  const scaled = value <= 1 ? value * 255 : value;
  return Math.max(0, Math.min(255, Math.round(scaled)));
}

function byte(value: number): string {
  return value.toString(16).padStart(2, "0");
}

function trim(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}
