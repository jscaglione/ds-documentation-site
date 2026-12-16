// Discover and preview a Figma file with as few API calls as possible.
// An identical copy lives at supabase/functions/_shared/discover.ts.
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// This module does not retry. A 429 throws with Retry-After and stops the sequence.

import { figmaApiError } from "./figmaApiError.ts";
import { nextAvailableComponent, type TakenComponentNames } from "./componentName.ts";

export type TokenKind = "color" | "typography" | "effect";

export interface DiscoveredComponent {
  nodeId: string;
  name: string;
  description: string;
  kind: "component" | "component_set";
}

export interface DiscoveredStyle {
  nodeId: string;
  name: string;
  description: string;
  tokenType: TokenKind;
}

export interface DiscoverResult {
  fileKey: string;
  components: DiscoveredComponent[];
  styles: DiscoveredStyle[];
  /** library: published endpoints were enough. file: a shallow file read filled gaps. */
  source: "library" | "file";
}

export interface VariantProp {
  name: string;
  type: string;
  defaultValue: string;
  options?: string[];
}

export interface PreviewComponent {
  nodeId: string;
  name: string;
  description: string;
  width: number | null;
  height: number | null;
  variantProps: VariantProp[];
  /** True when the page title had to be numbered because the name or slug was taken. */
  renamed: boolean;
  displayName: string;
  slug: string;
  status: "draft";
}

export class FigmaRequestError extends Error {
  status: number;
  retryAfter: string | null;

  constructor(status: number, message: string, retryAfter: string | null) {
    super(message);
    this.name = "FigmaRequestError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const NODE_BATCH = 20;

export async function discoverFigmaFile(
  fileKey: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DiscoverResult> {
  const get = (path: string) => figmaGet(fileKey, path, token, fetchImpl);
  const publishedComponents = mapLibraryComponents(await get(`/components`));
  const publishedSets = mapLibrarySets(await get(`/component_sets`));
  const publishedStyles = mapLibraryStyles(await get(`/styles`));

  let components = publishedComponents;
  let sets = publishedSets;
  let source: DiscoverResult["source"] = "library";

  // One file read, even when published styles exist. /styles omits local styles.
  // depth=2 is only needed when the component library was empty.
  const needComponents = components.length === 0 && sets.length === 0;
  const file = await get(needComponents ? "?depth=2" : "?depth=1");
  if (needComponents) {
    const fallback = componentsFromFile(file);
    components = fallback.components;
    sets = fallback.sets;
    source = "file";
  }
  const styles = mergeStyles(publishedStyles, stylesFromFile(file));
  if (publishedStyles.length === 0 && styles.length > 0) source = "file";

  return {
    fileKey,
    components: listComponents(components, sets),
    styles,
    source,
  };
}

export async function previewFigmaNodes(
  fileKey: string,
  nodeIds: string[],
  taken: TakenComponentNames,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PreviewComponent[]> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of nodeIds) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  if (unique.length === 0) return [];

  const documents = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < unique.length; i += NODE_BATCH) {
    const batch = unique.slice(i, i + NODE_BATCH);
    const ids = batch.map(id => encodeURIComponent(id)).join(",");
    const body = await figmaGet(fileKey, `/nodes?ids=${ids}`, token, fetchImpl);
    const nodes = asRecord(asRecord(body)?.nodes) ?? {};
    for (const [id, value] of Object.entries(nodes)) {
      const document = asRecord(asRecord(value)?.document);
      if (document) documents.set(id, document);
    }
  }

  const displayNames = [...(taken.displayNames ?? [])];
  const slugs = [...(taken.slugs ?? [])];
  const items: PreviewComponent[] = [];

  for (const nodeId of unique) {
    const document = documents.get(nodeId);
    if (!document) continue;
    const name = text(document.name) || "Untitled";
    const description = text(document.description);
    const box = asRecord(document.absoluteBoundingBox);
    const identity = nextAvailableComponent(name, { displayNames, slugs });
    displayNames.push(identity.displayName);
    slugs.push(identity.slug);
    items.push({
      nodeId,
      name,
      description,
      width: positive(box?.width),
      height: positive(box?.height),
      variantProps: variantProps(document.componentPropertyDefinitions),
      renamed: identity.displayName !== identity.name,
      displayName: identity.displayName,
      slug: identity.slug,
      status: "draft",
    });
  }

  return items;
}

async function figmaGet(
  fileKey: string,
  suffix: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const res = await fetchImpl(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}${suffix}`, {
    headers: { "X-Figma-Token": token },
  });
  const mapped = figmaApiError(res.status, res.headers.get("Retry-After"), "file");
  if (mapped) {
    void res.body?.cancel();
    throw new FigmaRequestError(mapped.status, mapped.message, mapped.retryAfter);
  }
  if (!res.ok) {
    void res.body?.cancel();
    throw new FigmaRequestError(502, `Figma API error ${res.status}`, null);
  }
  return res.json();
}

function listComponents(
  components: LibraryComponent[],
  sets: LibraryComponent[],
): DiscoveredComponent[] {
  const setItems: DiscoveredComponent[] = sets.map(set => ({
    nodeId: set.nodeId,
    name: set.name,
    description: set.description,
    kind: "component_set",
  }));
  const hideVariants = sets.length > 0;
  const singles: DiscoveredComponent[] = [];
  for (const component of components) {
    if (hideVariants && (component.componentSetId || component.name.includes("="))) continue;
    singles.push({
      nodeId: component.nodeId,
      name: component.name,
      description: component.description,
      kind: "component",
    });
  }
  return dedupe([...setItems, ...singles]).sort((a, b) => a.name.localeCompare(b.name) || a.nodeId.localeCompare(b.nodeId));
}

interface LibraryComponent {
  nodeId: string;
  name: string;
  description: string;
  componentSetId?: string;
}

function mapLibraryComponents(body: unknown): LibraryComponent[] {
  return mapLibraryList(asRecord(asRecord(body)?.meta)?.components);
}

function mapLibrarySets(body: unknown): LibraryComponent[] {
  return mapLibraryList(asRecord(asRecord(body)?.meta)?.component_sets);
}

function mapLibraryList(value: unknown): LibraryComponent[] {
  if (!Array.isArray(value)) return [];
  const items: LibraryComponent[] = [];
  for (const entry of value) {
    const row = asRecord(entry);
    const nodeId = text(row?.node_id);
    const name = text(row?.name);
    if (!nodeId || !name) continue;
    const componentSetId = text(row?.component_set_id) || text(row?.componentSetId) || undefined;
    items.push({
      nodeId,
      name,
      description: text(row?.description),
      componentSetId,
    });
  }
  return items;
}

function mapLibraryStyles(body: unknown): DiscoveredStyle[] {
  const value = asRecord(asRecord(body)?.meta)?.styles;
  if (!Array.isArray(value)) return [];
  const styles: DiscoveredStyle[] = [];
  for (const entry of value) {
    const row = asRecord(entry);
    const mapped = styleFrom(text(row?.node_id), text(row?.name), text(row?.description), text(row?.style_type) || text(row?.styleType));
    if (mapped) styles.push(mapped);
  }
  return dedupeStyles(styles);
}

function componentsFromFile(body: unknown): { components: LibraryComponent[]; sets: LibraryComponent[] } {
  const root = asRecord(body);
  const fromMaps = {
    components: mapFileComponentRecord(root?.components),
    sets: mapFileComponentRecord(root?.componentSets),
  };
  if (fromMaps.components.length > 0 || fromMaps.sets.length > 0) return fromMaps;
  const found = { components: [] as LibraryComponent[], sets: [] as LibraryComponent[] };
  walk(root?.document, found);
  return found;
}

function mapFileComponentRecord(value: unknown): LibraryComponent[] {
  const record = asRecord(value);
  if (!record) return [];
  const items: LibraryComponent[] = [];
  for (const [nodeId, entry] of Object.entries(record)) {
    const row = asRecord(entry);
    const name = text(row?.name);
    if (!nodeId || !name) continue;
    const componentSetId = text(row?.componentSetId) || text(row?.component_set_id) || undefined;
    items.push({
      nodeId,
      name,
      description: text(row?.description),
      componentSetId,
    });
  }
  return items;
}

function walk(node: unknown, found: { components: LibraryComponent[]; sets: LibraryComponent[] }) {
  const row = asRecord(node);
  if (!row) return;
  const name = text(row.name);
  const nodeId = text(row.id);
  if (nodeId && name && row.type === "COMPONENT_SET") {
    found.sets.push({ nodeId, name, description: text(row.description) });
  } else if (nodeId && name && row.type === "COMPONENT") {
    const componentSetId = text(row.componentSetId) || undefined;
    found.components.push({
      nodeId,
      name,
      description: text(row.description),
      componentSetId,
    });
  }
  if (Array.isArray(row.children)) {
    for (const child of row.children) walk(child, found);
  }
}

function stylesFromFile(body: unknown): DiscoveredStyle[] {
  const styles = asRecord(asRecord(body)?.styles);
  if (!styles) return [];
  const items: DiscoveredStyle[] = [];
  for (const [nodeId, entry] of Object.entries(styles)) {
    const row = asRecord(entry);
    const mapped = styleFrom(nodeId, text(row?.name), text(row?.description), text(row?.styleType) || text(row?.style_type));
    if (mapped) items.push(mapped);
  }
  return dedupeStyles(items);
}

function styleFrom(nodeId: string, name: string, description: string, styleType: string): DiscoveredStyle | null {
  const tokenType = tokenKind(styleType);
  if (!nodeId || !name || !tokenType) return null;
  return { nodeId, name, description, tokenType };
}

function tokenKind(styleType: string): TokenKind | null {
  switch (styleType.toUpperCase()) {
    case "FILL": return "color";
    case "TEXT": return "typography";
    case "EFFECT": return "effect";
    default: return null;
  }
}

function variantProps(value: unknown): VariantProp[] {
  const defs = asRecord(value);
  if (!defs) return [];
  const props: VariantProp[] = [];
  for (const [key, entry] of Object.entries(defs)) {
    const row = asRecord(entry);
    const name = key.replace(/#\d+$/, "");
    if (!name || !row) continue;
    const options = Array.isArray(row.variantOptions)
      ? row.variantOptions.map(option => String(option))
      : undefined;
    props.push({
      name,
      type: text(row.type) || "UNKNOWN",
      defaultValue: row.defaultValue == null ? "" : String(row.defaultValue),
      options,
    });
  }
  return props;
}

function dedupe(items: DiscoveredComponent[]): DiscoveredComponent[] {
  const seen = new Set<string>();
  const out: DiscoveredComponent[] = [];
  for (const item of items) {
    const key = `${item.kind}:${item.nodeId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Published styles win on a shared node id. Local styles fill the ids /styles left out. */
export function mergeStyles(published: DiscoveredStyle[], local: DiscoveredStyle[]): DiscoveredStyle[] {
  return dedupeStyles([...published, ...local]);
}

function dedupeStyles(items: DiscoveredStyle[]): DiscoveredStyle[] {
  const seen = new Set<string>();
  const out: DiscoveredStyle[] = [];
  for (const item of items) {
    if (seen.has(item.nodeId)) continue;
    seen.add(item.nodeId);
    out.push(item);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}
