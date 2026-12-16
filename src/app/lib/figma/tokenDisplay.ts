// Turn a design_tokens row into the fields the Colors and Typography pages show.
// Style imports store hex, fills, font metrics, or effects beside figmaNodeId and description.

export interface TokenRow {
  id: string;
  name: string;
  collection: string;
  tokenType: string;
  value: unknown;
  mode: string;
  status: "draft" | "published";
  syncStatus: string | null;
  removedInFigmaAt: string | null;
}

interface TokenFlags {
  draft: boolean;
  removed: boolean;
  mode: string;
}

export interface ColorTokenView extends TokenFlags {
  id: string;
  name: string;
  collection: string;
  hex: string | null;
  css: string | null;
  copyText: string | null;
  fillKind: string | null;
}

export interface TypeTokenView extends TokenFlags {
  id: string;
  name: string;
  collection: string;
  fontFamily: string | null;
  fontSize: string | null;
  fontWeight: string | null;
  lineHeight: string | null;
}

export interface EffectTokenView extends TokenFlags {
  id: string;
  name: string;
  collection: string;
  shadow: string | null;
}

export function presentColor(row: TokenRow): ColorTokenView {
  const color = readColor(row.value);
  return {
    id: row.id,
    name: row.name,
    collection: row.collection,
    hex: color?.hex ?? null,
    css: color?.css ?? null,
    copyText: color?.hex ?? null,
    fillKind: text(asRecord(row.value)?.fillKind) || null,
    ...flags(row),
  };
}

export function presentType(row: TokenRow): TypeTokenView {
  const record = asRecord(row.value) ?? {};
  const style = asRecord(record.style) ?? {};
  return {
    id: row.id,
    name: row.name,
    collection: row.collection,
    fontFamily: text(record.fontFamily) || text(record.font) || text(style.fontFamily) || null,
    fontSize: formatSize(record.fontSize ?? style.fontSize),
    fontWeight: formatWeight(record.fontWeight ?? style.fontWeight),
    lineHeight: formatLineHeight(record, style),
    ...flags(row),
  };
}

export function presentEffect(row: TokenRow): EffectTokenView {
  return {
    id: row.id,
    name: row.name,
    collection: row.collection,
    shadow: readShadow(row.value),
    ...flags(row),
  };
}

export function groupByCollection<T extends { collection: string }>(items: T[]): { collection: string; items: T[] }[] {
  const groups: { collection: string; items: T[] }[] = [];
  for (const item of items) {
    const collection = item.collection.trim() || "Styles";
    const last = groups[groups.length - 1];
    if (last && last.collection === collection) last.items.push(item);
    else groups.push({ collection, items: [item] });
  }
  return groups;
}

function flags(row: TokenRow): TokenFlags {
  return {
    draft: row.status === "draft",
    removed: row.syncStatus === "removed" || Boolean(row.removedInFigmaAt),
    mode: row.mode.trim(),
  };
}

function readColor(value: unknown): { hex: string; css: string } | null {
  if (typeof value === "string") return colorFromString(value);
  const record = asRecord(value);
  if (!record) return null;
  const direct = colorFromString(text(record.hex)) ?? colorFromString(text(record.color)) ?? colorFromChannels(record.color);
  if (direct) return direct;
  if (Array.isArray(record.fills)) {
    for (const fill of record.fills) {
      const paint = colorFromChannels(asRecord(fill)?.color);
      if (paint) return paint;
    }
  }
  return colorFromChannels(record);
}

function readShadow(value: unknown): string | null {
  const record = asRecord(value);
  const entries = record && Array.isArray(record.effects) ? record.effects : [record ?? value];
  const shadows: string[] = [];
  for (const entry of entries) {
    const row = asRecord(entry);
    if (!row) continue;
    const type = text(row.type).toUpperCase();
    const offset = asRecord(row.offset);
    const x = num(row.offsetX ?? row.x ?? offset?.x);
    const y = num(row.offsetY ?? row.y ?? offset?.y);
    const blur = num(row.radius ?? row.blur);
    const spread = num(row.spread) ?? 0;
    const color = colorFromChannels(row.color);
    const known = type === "DROP_SHADOW" || type === "INNER_SHADOW";
    if (!known && x == null && y == null && blur == null && !color) continue;
    const inset = type === "INNER_SHADOW" ? "inset " : "";
    shadows.push(`${inset}${x ?? 0}px ${y ?? 0}px ${blur ?? 0}px ${spread}px ${color?.css ?? "rgba(14, 15, 22, 0.16)"}`);
  }
  return shadows.length > 0 ? shadows.join(", ") : null;
}

function colorFromChannels(value: unknown): { hex: string; css: string } | null {
  const row = asRecord(value);
  if (!row || typeof row.r !== "number" || typeof row.g !== "number" || typeof row.b !== "number") return null;
  const red = channel(row.r);
  const green = channel(row.g);
  const blue = channel(row.b);
  const alpha = typeof row.a === "number" ? (row.a > 1 ? row.a / 255 : row.a) : 1;
  const hex = `#${byte(red)}${byte(green)}${byte(blue)}${alpha >= 0.999 ? "" : byte(Math.round(alpha * 255))}`.toUpperCase();
  const css = alpha >= 0.999 ? hex : `rgba(${red}, ${green}, ${blue}, ${trim(alpha)})`;
  return { hex, css };
}

function colorFromString(value: string): { hex: string; css: string } | null {
  const trimmed = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hex) {
    const normalized = normalizeHex(hex[1]);
    return { hex: normalized, css: normalized };
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i.exec(trimmed);
  if (!rgb) return null;
  return colorFromChannels({
    r: Number(rgb[1]),
    g: Number(rgb[2]),
    b: Number(rgb[3]),
    a: rgb[4] == null || rgb[4] === "" ? 1 : Number(rgb[4]),
  });
}

function normalizeHex(body: string): string {
  const expanded = body.length === 3
    ? body.split("").map(char => char + char).join("")
    : body;
  return `#${expanded.toUpperCase()}`;
}

function formatSize(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return `${trim(value)}px`;
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function formatWeight(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.round(value));
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function formatLineHeight(record: Record<string, unknown>, style: Record<string, unknown>): string | null {
  const direct = record.lineHeight ?? record.lineHeightPx;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  if (typeof direct === "number" && Number.isFinite(direct) && direct > 0) {
    return direct <= 4 ? trim(direct) : `${trim(direct)}px`;
  }
  const unit = text(style.lineHeightUnit);
  if (unit === "FONT_SIZE_%" || unit === "INTRINSIC_%") {
    const percent = num(style.lineHeightPercent ?? style.lineHeightPercentFontSize);
    if (percent != null) return `${trim(percent)}%`;
  }
  const pixels = num(style.lineHeightPx);
  if (pixels != null && pixels > 0) return `${trim(pixels)}px`;
  return null;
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
