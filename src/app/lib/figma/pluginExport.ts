// Read a JSON file written by figma-plugin/ and turn the selection into the
// same draft rows the Figma URL import stores. This module does not call Figma.
// Editors save the rows with the browser Supabase client. See persistPluginImport.ts.

import { nameImportBatch, mapStylesToTokenDrafts, tokenIdentity } from "./importPlan.ts";
import type { TakenComponentNames } from "./componentName.ts";
import type {
  DiscoveredComponent,
  DiscoveredStyle,
  PreviewComponent,
  TokenKind,
  VariantProp,
} from "./discover.ts";
import { styleValueFromNode, type StyleValue } from "./styleValue.ts";

export const PLUGIN_EXPORT_SCHEMA_VERSION = 1;

export type PluginComponentKind = "component" | "component_set";
export type PluginStyleType = "FILL" | "TEXT" | "EFFECT";

export interface PluginProperty {
  type: string;
  defaultValue: string | boolean | number;
  variantOptions?: string[];
}

export interface PluginVariantGroup {
  values: string[];
}

export interface PluginVariant {
  nodeId: string;
  name: string;
  properties?: Record<string, string>;
}

export interface PluginComponent {
  nodeId: string;
  name: string;
  kind: PluginComponentKind;
  description: string;
  pageName: string;
  variants: PluginVariant[];
  componentProperties: Record<string, PluginProperty>;
  variantGroupProperties: Record<string, PluginVariantGroup>;
}

export interface PluginStyle {
  nodeId: string;
  styleId: string;
  name: string;
  styleType: PluginStyleType;
  description: string;
  /** Paint, type, or effect fields written by figma-plugin/code.js. */
  value: Record<string, unknown>;
}

export interface PluginExportV1 {
  schemaVersion: 1;
  fileName: string;
  fileKey: string | null;
  exportedAt: string;
  components: PluginComponent[];
  styles: PluginStyle[];
}

export type PluginExportResult =
  | { ok: true; value: PluginExportV1 }
  | { ok: false; errors: string[] };

export interface PluginListedComponent extends DiscoveredComponent {
  pageName: string;
  variantCount: number;
}

export interface PluginImportSelection {
  componentNodeIds: string[];
  styleNodeIds: string[];
}

export interface PluginImportContext {
  taken: TakenComponentNames;
  existingNodeIds: Iterable<string>;
  /** Keys from tokenIdentity for tokens already stored for this file. */
  existingTokenKeys: Iterable<string>;
}

export interface PluginComponentRow {
  slug: string;
  name: string;
  display_name: string;
  status: "draft";
  figma_node_id: string;
  content: { description: string; body: string };
  props: VariantProp[];
  variants: PluginVariant[];
  figma_snapshot: {
    name: string;
    description: string;
    variantProps: VariantProp[];
    width: null;
    height: null;
    imageHash: null;
  };
  sync_status: "in_sync";
}

export interface PluginTokenRow {
  collection: string;
  name: string;
  token_type: TokenKind;
  value: StyleValue;
  mode: "";
  status: "draft";
  figma_snapshot: { description: string; tokenType: TokenKind };
  sync_status: "in_sync";
}

export interface PlannedPluginComponent {
  nodeId: string;
  name: string;
  displayName: string;
  slug: string;
  renamed: boolean;
  description: string;
  pageName: string;
  kind: PluginComponentKind;
  variantCount: number;
  preview: PreviewComponent;
  row: PluginComponentRow;
}

export interface PlannedPluginToken {
  nodeId: string;
  name: string;
  collection: string;
  tokenType: TokenKind;
  description: string;
  summaryName: string;
  row: PluginTokenRow;
}

export interface PluginImportSkip {
  nodeId: string;
  name: string;
  reason: string;
  kind: "component" | "token";
}

export interface PluginImportPlan {
  fileKey: string | null;
  fileName: string;
  sourceUrl: string | null;
  components: PlannedPluginComponent[];
  tokens: PlannedPluginToken[];
  skipped: PluginImportSkip[];
}

const MAX_ERRORS = 30;
const STYLE_TOKEN: Record<PluginStyleType, TokenKind> = {
  FILL: "color",
  TEXT: "typography",
  EFFECT: "effect",
};

const FONT_WEIGHTS: Record<string, number> = {
  thin: 100,
  hairline: 100,
  "extra light": 200,
  extralight: 200,
  ultralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  roman: 400,
  book: 400,
  medium: 500,
  "semi bold": 600,
  semibold: 600,
  "demi bold": 600,
  demibold: 600,
  bold: 700,
  "extra bold": 800,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
};

export function parsePluginExportText(text: string): PluginExportResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, errors: ["Paste a JSON export or choose a .json file."] };
  try {
    return parsePluginExport(JSON.parse(trimmed) as unknown);
  } catch {
    return { ok: false, errors: ["This is not valid JSON. Check the file and try again."] };
  }
}

export function parsePluginExport(input: unknown): PluginExportResult {
  const errors: string[] = [];
  const root = asRecord(input);
  if (!root) {
    return { ok: false, errors: ["The export must be a JSON object."] };
  }

  if (!Object.prototype.hasOwnProperty.call(root, "schemaVersion")) {
    errors.push("This export is missing schemaVersion. Use the local Figma plugin, which writes version 1.");
  } else if (root.schemaVersion !== PLUGIN_EXPORT_SCHEMA_VERSION) {
    errors.push(`This export uses schema version ${shownVersion(root.schemaVersion)}. This site reads version 1.`);
  }

  const fileName = readFileName(root.fileName, errors);
  const fileKey = readFileKey(root, errors);
  const exportedAt = readExportedAt(root.exportedAt, errors);
  const components = readComponents(root.components, errors);
  const styles = readStyles(root.styles, errors);

  if (errors.length > 0) return { ok: false, errors: capErrors(errors) };
  return {
    ok: true,
    value: {
      schemaVersion: 1,
      fileName,
      fileKey,
      exportedAt,
      components,
      styles,
    },
  };
}

export function listPluginExport(exported: PluginExportV1): {
  fileName: string;
  fileKey: string | null;
  exportedAt: string;
  components: PluginListedComponent[];
  styles: DiscoveredStyle[];
} {
  return {
    fileName: exported.fileName,
    fileKey: exported.fileKey,
    exportedAt: exported.exportedAt,
    components: exported.components.map(component => ({
      nodeId: component.nodeId,
      name: component.name,
      description: component.description,
      kind: component.kind,
      pageName: component.pageName,
      variantCount: component.kind === "component_set" ? component.variants.length : 0,
    })),
    styles: exported.styles.map(style => ({
      nodeId: style.nodeId,
      name: style.name,
      description: style.description,
      tokenType: STYLE_TOKEN[style.styleType],
    })),
  };
}

/** A figma.com URL that satisfies figma_sources.url. Null when the file has no key. */
export function sourceUrlForFileKey(fileKey: string | null): string | null {
  if (!fileKey) return null;
  return `https://www.figma.com/design/${encodeURIComponent(fileKey)}`;
}

export function variantPropsFromPlugin(component: PluginComponent): VariantProp[] {
  const props: VariantProp[] = [];
  const seen = new Set<string>();
  for (const [rawName, entry] of Object.entries(component.componentProperties)) {
    const name = propertyName(rawName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const group = component.variantGroupProperties[name] ?? component.variantGroupProperties[rawName];
    const fromProperty = entry.variantOptions?.map(option => option.trim()).filter(Boolean);
    const fromGroup = group?.values.map(value => value.trim()).filter(Boolean);
    const options = fromProperty && fromProperty.length > 0 ? fromProperty : fromGroup;
    props.push({
      name,
      type: entry.type || "UNKNOWN",
      defaultValue: String(entry.defaultValue),
      ...(options && options.length > 0 ? { options } : {}),
    });
  }
  for (const [rawName, group] of Object.entries(component.variantGroupProperties)) {
    const name = propertyName(rawName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const options = group.values.map(value => value.trim()).filter(Boolean);
    props.push({
      name,
      type: "VARIANT",
      defaultValue: options[0] ?? "",
      ...(options.length > 0 ? { options } : {}),
    });
  }
  return props;
}

/** Color, text, and effect values in the design_tokens.value shape the docs pages render. */
export function styleValueFromPlugin(style: PluginStyle): StyleValue {
  const tokenType = STYLE_TOKEN[style.styleType];
  const fromDocument = styleValueFromNode(style.nodeId, style.description, documentFromPlugin(style), tokenType);
  const flat = flatStyleValue(style.value, tokenType);
  const merged: StyleValue = {
    ...flat,
    ...definedStyleFields(fromDocument),
    figmaNodeId: style.nodeId,
    description: style.description,
  };
  if (tokenType === "color" && !merged.hex) {
    const hex = normalizeExportedHex(style.value.hex) ?? normalizeExportedHex(style.value.rgba);
    if (hex) {
      merged.hex = hex;
      if (!merged.fillKind || merged.fillKind === "none") merged.fillKind = "solid";
    }
  }
  return merged;
}

export function planPluginImport(
  exported: PluginExportV1,
  selection: PluginImportSelection,
  context: PluginImportContext = { taken: {}, existingNodeIds: [], existingTokenKeys: [] },
): PluginImportPlan {
  const selectedComponents = new Set(selection.componentNodeIds);
  const selectedStyles = new Set(selection.styleNodeIds);
  const existingNodes = new Set(context.existingNodeIds);
  const existingTokens = new Set(context.existingTokenKeys);
  const skipped: PluginImportSkip[] = [];
  const fresh: PluginComponent[] = [];

  for (const component of exported.components) {
    if (!selectedComponents.has(component.nodeId)) continue;
    if (existingNodes.has(component.nodeId)) {
      skipped.push({
        nodeId: component.nodeId,
        name: component.name,
        reason: "Already imported. The page was left as it is.",
        kind: "component",
      });
      continue;
    }
    fresh.push(component);
  }

  const named = nameImportBatch(fresh, context.taken);
  const components: PlannedPluginComponent[] = named.map((entry, index) => {
    const component = fresh[index];
    const variantProps = variantPropsFromPlugin(component);
    const variants = component.variants.map(variant => ({
      nodeId: variant.nodeId,
      name: variant.name,
      ...(variant.properties ? { properties: { ...variant.properties } } : {}),
    }));
    const preview: PreviewComponent = {
      nodeId: component.nodeId,
      name: entry.item.name,
      description: component.description,
      width: null,
      height: null,
      variantProps,
      renamed: entry.renamed,
      displayName: entry.displayName,
      slug: entry.slug,
      status: "draft",
    };
    return {
      nodeId: component.nodeId,
      name: entry.item.name,
      displayName: entry.displayName,
      slug: entry.slug,
      renamed: entry.renamed,
      description: component.description,
      pageName: component.pageName,
      kind: component.kind,
      variantCount: component.kind === "component_set" ? variants.length : 0,
      preview,
      row: {
        slug: entry.slug,
        name: entry.item.name,
        display_name: entry.displayName,
        status: "draft",
        figma_node_id: component.nodeId,
        content: { description: component.description, body: "" },
        props: variantProps,
        variants,
        figma_snapshot: {
          name: entry.item.name,
          description: component.description,
          variantProps,
          width: null,
          height: null,
          imageHash: null,
        },
        sync_status: "in_sync",
      },
    };
  });

  const seenTokens = new Set<string>();
  const tokens: PlannedPluginToken[] = [];
  for (const style of exported.styles) {
    if (!selectedStyles.has(style.nodeId)) continue;
    const [draft] = mapStylesToTokenDrafts([{
      nodeId: style.nodeId,
      name: style.name,
      description: style.description,
      tokenType: STYLE_TOKEN[style.styleType],
    }]);
    if (!draft) continue;
    const key = tokenIdentity(draft);
    const label = draft.collection ? `${draft.collection}/${draft.name}` : draft.name;
    if (seenTokens.has(key)) {
      skipped.push({
        nodeId: style.nodeId,
        name: label,
        reason: "A token with this name is already in this export.",
        kind: "token",
      });
      continue;
    }
    if (existingTokens.has(key)) {
      skipped.push({
        nodeId: style.nodeId,
        name: label,
        reason: "A token with this name already exists for this file.",
        kind: "token",
      });
      continue;
    }
    seenTokens.add(key);
    const value = styleValueFromPlugin(style);
    tokens.push({
      nodeId: style.nodeId,
      name: draft.name,
      collection: draft.collection,
      tokenType: draft.tokenType,
      description: style.description,
      summaryName: label,
      row: {
        collection: draft.collection,
        name: draft.name,
        token_type: draft.tokenType,
        value,
        mode: "",
        status: "draft",
        figma_snapshot: { description: style.description, tokenType: draft.tokenType },
        sync_status: "in_sync",
      },
    });
  }

  return {
    fileKey: exported.fileKey,
    fileName: exported.fileName.trim() || "Figma file",
    sourceUrl: sourceUrlForFileKey(exported.fileKey),
    components,
    tokens,
    skipped,
  };
}

function readFileName(value: unknown, errors: string[]): string {
  if (typeof value !== "string") {
    errors.push("fileName must be the name of the Figma file.");
    return "";
  }
  return value.trim();
}

function readFileKey(root: Record<string, unknown>, errors: string[]): string | null {
  if (!Object.prototype.hasOwnProperty.call(root, "fileKey")) {
    errors.push("This export is missing fileKey. Use null when Figma has no file key.");
    return null;
  }
  const value = root.fileKey;
  if (value === null) return null;
  if (typeof value !== "string") {
    errors.push("fileKey must be a Figma file key or null.");
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    errors.push("fileKey is empty. Use null when Figma has no file key.");
    return null;
  }
  if (!/^[A-Za-z0-9]+$/.test(trimmed)) {
    errors.push("fileKey must contain only letters and numbers, or be null.");
    return null;
  }
  return trimmed;
}

function readExportedAt(value: unknown, errors: string[]): string {
  if (typeof value !== "string" || !value.trim() || Number.isNaN(Date.parse(value))) {
    errors.push("exportedAt must be an ISO date, such as 2026-12-17T15:00:00.000Z.");
    return "";
  }
  return value.trim();
}

function readComponents(value: unknown, errors: string[]): PluginComponent[] {
  if (!Array.isArray(value)) {
    errors.push(value == null ? "This export is missing components." : "components must be a list. An empty list is fine.");
    return [];
  }
  const components: PluginComponent[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    const label = `Component ${index + 1}`;
    const row = asRecord(entry);
    if (!row) {
      errors.push(`${label} must be an object.`);
      return;
    }
    const name = readName(row.name, `${label} is missing a name.`, errors);
    const who = name ? `${label} (${name})` : label;
    const nodeId = readNodeId(row.nodeId, `${who} is missing a node id.`, errors);
    const kind = readKind(row.kind, who, errors);
    const description = readTextField(row, "description", `${who} is missing description.`, errors);
    const pageName = readTextField(row, "pageName", `${who} is missing pageName.`, errors);
    const variants = readVariants(row.variants, who, errors);
    const componentProperties = readProperties(row.componentProperties, who, errors);
    const variantGroupProperties = readVariantGroups(row.variantGroupProperties, who, errors);
    if (!nodeId || !name || !kind || description == null || pageName == null || !variants || !componentProperties || !variantGroupProperties) return;
    if (seen.has(nodeId)) {
      errors.push(`${who} uses node id ${nodeId}, which is already used by another component.`);
      return;
    }
    seen.add(nodeId);
    components.push({
      nodeId,
      name,
      kind,
      description,
      pageName,
      variants,
      componentProperties,
      variantGroupProperties,
    });
  });
  return components;
}

function readStyles(value: unknown, errors: string[]): PluginStyle[] {
  if (!Array.isArray(value)) {
    errors.push(value == null ? "This export is missing styles." : "styles must be a list. An empty list is fine.");
    return [];
  }
  const styles: PluginStyle[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    const label = `Style ${index + 1}`;
    const row = asRecord(entry);
    if (!row) {
      errors.push(`${label} must be an object.`);
      return;
    }
    const name = readName(row.name, `${label} is missing a name.`, errors);
    const who = name ? `${label} (${name})` : label;
    const nodeId = readNodeId(row.nodeId, `${who} is missing a node id.`, errors);
    const styleId = readStyleId(row.styleId, who, errors);
    const styleType = readStyleType(row.styleType, who, errors);
    const description = readTextField(row, "description", `${who} is missing description.`, errors);
    const styleValue = readStyleValue(row.value, who, errors);
    if (!nodeId || !name || !styleId || !styleType || description == null || !styleValue) return;
    if (seen.has(nodeId)) {
      errors.push(`${who} uses node id ${nodeId}, which is already used by another style.`);
      return;
    }
    seen.add(nodeId);
    styles.push({
      nodeId,
      styleId,
      name,
      styleType,
      description,
      value: styleValue,
    });
  });
  return styles;
}

function readVariants(value: unknown, who: string, errors: string[]): PluginVariant[] | null {
  if (!Array.isArray(value)) {
    errors.push(`${who} is missing variants. Use an empty list when there are none.`);
    return null;
  }
  const variants: PluginVariant[] = [];
  for (let index = 0; index < value.length; index++) {
    const row = asRecord(value[index]);
    const label = `${who}, variant ${index + 1}`;
    if (!row) {
      errors.push(`${label} must be an object with a node id and a name.`);
      return null;
    }
    const nodeId = typeof row.nodeId === "string" ? row.nodeId.trim() : "";
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!nodeId || !name) {
      errors.push(`${label} needs a node id and a name.`);
      return null;
    }
    let properties: Record<string, string> | undefined;
    if (row.properties != null) {
      const record = asRecord(row.properties);
      if (!record) {
        errors.push(`${label} has properties that are not an object.`);
        return null;
      }
      properties = {};
      for (const [key, propertyValue] of Object.entries(record)) {
        if (typeof propertyValue !== "string") {
          errors.push(`${label} has a property ${key} that is not text.`);
          return null;
        }
        properties[key] = propertyValue;
      }
    }
    variants.push({ nodeId, name, ...(properties ? { properties } : {}) });
  }
  return variants;
}

function readProperties(value: unknown, who: string, errors: string[]): Record<string, PluginProperty> | null {
  const record = asRecord(value);
  if (!record) {
    errors.push(`${who} is missing componentProperties. Use an empty object when there are none.`);
    return null;
  }
  const properties: Record<string, PluginProperty> = {};
  for (const [key, entry] of Object.entries(record)) {
    const row = asRecord(entry);
    if (!row) {
      errors.push(`${who} has a component property ${key} that is not an object.`);
      return null;
    }
    const type = typeof row.type === "string" && row.type.trim() ? row.type.trim() : "UNKNOWN";
    let defaultValue: PluginProperty["defaultValue"] = "";
    if (typeof row.defaultValue === "string" || typeof row.defaultValue === "boolean" || typeof row.defaultValue === "number") {
      defaultValue = row.defaultValue;
    } else if (row.defaultValue != null) {
      errors.push(`${who} has a component property ${key} whose default is not text, a number, or a boolean.`);
      return null;
    }
    let variantOptions: string[] | undefined;
    if (row.variantOptions != null) {
      if (!Array.isArray(row.variantOptions) || row.variantOptions.some(option => typeof option !== "string")) {
        errors.push(`${who} has a component property ${key} whose options are not a list of text.`);
        return null;
      }
      variantOptions = row.variantOptions;
    }
    properties[key] = { type, defaultValue, ...(variantOptions ? { variantOptions } : {}) };
  }
  return properties;
}

function readVariantGroups(value: unknown, who: string, errors: string[]): Record<string, PluginVariantGroup> | null {
  const record = asRecord(value);
  if (!record) {
    errors.push(`${who} is missing variantGroupProperties. Use an empty object when there are none.`);
    return null;
  }
  const groups: Record<string, PluginVariantGroup> = {};
  for (const [key, entry] of Object.entries(record)) {
    const row = asRecord(entry);
    if (!row || !Array.isArray(row.values) || row.values.some(item => typeof item !== "string")) {
      errors.push(`${who} has a variant group ${key} without a list of text values.`);
      return null;
    }
    groups[key] = { values: row.values };
  }
  return groups;
}

function readStyleValue(value: unknown, who: string, errors: string[]): Record<string, unknown> | null {
  const record = asRecord(value);
  if (!record) {
    errors.push(`${who} is missing a value object with the color, type, or effect fields.`);
    return null;
  }
  if (record.paints != null && (!Array.isArray(record.paints) || record.paints.some(paint => !asRecord(paint)))) {
    errors.push(`${who} has paints that are not a list of objects.`);
    return null;
  }
  if (record.effects != null && (!Array.isArray(record.effects) || record.effects.some(effect => !asRecord(effect)))) {
    errors.push(`${who} has effects that are not a list of objects.`);
    return null;
  }
  if (record.lineHeight != null && typeof record.lineHeight !== "string" && !asRecord(record.lineHeight)) {
    errors.push(`${who} has a line height that is not text or an object.`);
    return null;
  }
  if (record.letterSpacing != null && typeof record.letterSpacing !== "string" && typeof record.letterSpacing !== "number" && !asRecord(record.letterSpacing)) {
    errors.push(`${who} has letter spacing that is not text, a number, or an object.`);
    return null;
  }
  return record;
}

function readKind(value: unknown, who: string, errors: string[]): PluginComponentKind | null {
  if (value === "component" || value === "component_set") return value;
  errors.push(`${who} has kind ${shownVersion(value)}. Use "component" or "component_set".`);
  return null;
}

function readStyleType(value: unknown, who: string, errors: string[]): PluginStyleType | null {
  const type = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (type === "FILL" || type === "TEXT" || type === "EFFECT") return type;
  errors.push(`${who} has style type ${shownVersion(value)}. This site imports FILL, TEXT, and EFFECT styles.`);
  return null;
}

function readStyleId(value: unknown, who: string, errors: string[]): string | null {
  if (typeof value !== "string" || !value.trim()) {
    errors.push(`${who} is missing styleId.`);
    return null;
  }
  return value.trim();
}

function readNodeId(value: unknown, message: string, errors: string[]): string | null {
  if (typeof value !== "string" || !value.trim()) {
    errors.push(message);
    return null;
  }
  return value.trim();
}

function readName(value: unknown, message: string, errors: string[]): string | null {
  if (typeof value !== "string" || !value.trim()) {
    errors.push(message);
    return null;
  }
  return value.trim();
}

function readTextField(row: Record<string, unknown>, key: string, message: string, errors: string[]): string | null {
  if (!Object.prototype.hasOwnProperty.call(row, key) || typeof row[key] !== "string") {
    errors.push(message);
    return null;
  }
  return (row[key] as string).trim();
}

function documentFromPlugin(style: PluginStyle): unknown {
  const value = style.value;
  if (style.styleType === "FILL") {
    if (!Array.isArray(value.paints)) return {};
    return {
      fills: value.paints.map(paint => {
        const row = asRecord(paint) ?? {};
        return {
          type: text(row.type) || "UNKNOWN",
          ...(row.visible === false ? { visible: false } : {}),
          ...(typeof row.opacity === "number" ? { opacity: row.opacity } : {}),
          ...(asRecord(row.color) ? { color: row.color } : {}),
        };
      }),
    };
  }
  if (style.styleType === "TEXT") return { style: textStyleDocument(value) };
  if (style.styleType === "EFFECT") return { effects: Array.isArray(value.effects) ? value.effects : [] };
  return {};
}

function textStyleDocument(value: Record<string, unknown>): Record<string, unknown> {
  const lineHeight = asRecord(value.lineHeight);
  const letterSpacing = asRecord(value.letterSpacing);
  const fontStyle = text(value.fontStyle);
  const fontWeight = typeof value.fontWeight === "number" ? value.fontWeight : inferWeight(fontStyle);
  const style: Record<string, unknown> = {};
  const family = text(value.fontFamily);
  if (family) style.fontFamily = family;
  if (typeof value.fontSize === "number") style.fontSize = value.fontSize;
  if (fontWeight != null) style.fontWeight = fontWeight;
  if (fontStyle) style.fontStyle = fontStyle;
  if (lineHeight) {
    const unit = text(lineHeight.unit).toUpperCase();
    if ((unit === "PERCENT" || unit === "FONT_SIZE_%") && typeof lineHeight.value === "number") {
      style.lineHeightUnit = "FONT_SIZE_%";
      style.lineHeightPercent = lineHeight.value;
    } else if (unit === "PIXELS" && typeof lineHeight.value === "number") {
      style.lineHeightUnit = "PIXELS";
      style.lineHeightPx = lineHeight.value;
    }
  }
  if (letterSpacing && typeof letterSpacing.value === "number") {
    style.letterSpacing = letterSpacing.value;
    if (text(letterSpacing.unit).toUpperCase() === "PERCENT") style.letterSpacingUnit = "PERCENT";
  } else if (typeof value.letterSpacing === "number") {
    style.letterSpacing = value.letterSpacing;
  }
  const textCase = text(value.textCase);
  if (textCase) style.textCase = textCase;
  return style;
}

function flatStyleValue(value: Record<string, unknown>, tokenType: TokenKind): Partial<StyleValue> {
  if (tokenType === "color") {
    const hex = normalizeExportedHex(value.hex) ?? normalizeExportedHex(value.rgba);
    return hex ? { hex, fillKind: "solid" } : {};
  }
  if (tokenType !== "typography") return {};
  const out: Partial<StyleValue> = {};
  const family = text(value.fontFamily);
  if (family) out.fontFamily = family;
  if (typeof value.fontSize === "number") out.fontSize = value.fontSize;
  const fontStyle = text(value.fontStyle);
  if (fontStyle) out.fontStyle = fontStyle;
  const weight = typeof value.fontWeight === "number" ? value.fontWeight : inferWeight(fontStyle);
  if (weight != null) out.fontWeight = weight;
  if (typeof value.lineHeight === "string" && value.lineHeight.trim()) out.lineHeight = value.lineHeight.trim();
  if (typeof value.letterSpacing === "string" && value.letterSpacing.trim()) out.letterSpacing = value.letterSpacing.trim();
  const textCase = text(value.textCase);
  if (textCase && textCase.toUpperCase() !== "ORIGINAL") out.textCase = textCase.toUpperCase();
  return out;
}

function definedStyleFields(value: StyleValue): Partial<StyleValue> {
  const out: Partial<StyleValue> = {};
  for (const [key, field] of Object.entries(value)) {
    if (field == null || field === "") continue;
    if (key === "fillKind" && field === "none") continue;
    if (Array.isArray(field) && field.length === 0) continue;
    (out as Record<string, unknown>)[key] = field;
  }
  return out;
}

function inferWeight(fontStyle: string): number | null {
  const stripped = fontStyle.toLowerCase().replace(/\s*italic\s*/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped) return null;
  return FONT_WEIGHTS[stripped] ?? null;
}

function normalizeExportedHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hex) {
    const body = hex[1].length === 3 ? hex[1].split("").map(char => char + char).join("") : hex[1];
    return `#${body.toUpperCase()}`;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i.exec(trimmed);
  if (!rgb) return null;
  const red = clampChannel(Number(rgb[1]));
  const green = clampChannel(Number(rgb[2]));
  const blue = clampChannel(Number(rgb[3]));
  const alpha = rgb[4] == null || rgb[4] === "" ? 1 : Number(rgb[4]);
  const base = `#${toByte(red)}${toByte(green)}${toByte(blue)}`;
  return alpha >= 0.999 ? base : `${base}${toByte(Math.round(Math.max(0, Math.min(1, alpha)) * 255))}`;
}

function propertyName(raw: string): string {
  return raw.replace(/#[0-9]+(?::[0-9]+)?$/, "").trim();
}

function shownVersion(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value == null) return "nothing";
  return "an unknown value";
}

function capErrors(errors: string[]): string[] {
  if (errors.length <= MAX_ERRORS) return errors;
  return [...errors.slice(0, MAX_ERRORS), `${errors.length - MAX_ERRORS} more problems were left out of this list.`];
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toByte(value: number): string {
  return value.toString(16).padStart(2, "0").toUpperCase();
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}
