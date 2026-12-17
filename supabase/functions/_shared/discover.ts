// Discover and preview a Figma file with as few API calls as possible.
// An identical copy lives at supabase/functions/_shared/discover.ts.
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// This module does not retry. A 429 throws with Retry-After and stops the sequence.
//
// Published /components and /component_sets omit local components. The file
// tree is always read and merged with those lists. depth=2 returns pages and
// their top-level layers; frames, sections, and groups below that are expanded
// one level at a time. Component and component-set interiors are not fetched.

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
  /**
   * library: published components or component sets were returned, unless styles
   * existed only in the file. file: those published lists were empty, or styles
   * came only from the file.
   */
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
/** Containers expanded per /nodes call while looking for nested components. */
const STRUCTURE_BATCH = 20;
const CONTAINER_TYPES = new Set(["DOCUMENT", "CANVAS", "FRAME", "SECTION", "GROUP"]);

export async function discoverFigmaFile(
  fileKey: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
  // Figma appends node-id when a link is copied. It selects a layer in the
  // editor and does not limit discovery. `ids` on the file read would.
  nodeId: string | null = null,
): Promise<DiscoverResult> {
  const get = (path: string) => figmaGet(fileKey, path, token, fetchImpl);
  const publishedComponents = mapLibraryComponents(await get(`/components`));
  const publishedSets = mapLibrarySets(await get(`/component_sets`));
  const publishedStyles = mapLibraryStyles(await get(`/styles`));

  // One file read, even when published styles exist. /styles omits local styles.
  // The same read supplies local components the published endpoints skip.
  const file = await get(wholeFilePath(nodeId));
  const local = await localComponents(file, get);
  const styles = mergeStyles(publishedStyles, stylesFromFile(file));

  let source: DiscoverResult["source"] = "library";
  if (publishedComponents.length === 0 && publishedSets.length === 0) source = "file";
  if (publishedStyles.length === 0 && styles.length > 0) source = "file";

  return {
    fileKey,
    components: listComponents(
      mergeLibrary(publishedComponents, local.components),
      mergeLibrary(publishedSets, local.sets),
    ),
    styles,
    source,
  };
}

/** Pages and the top-level layer on each page, for the whole file. */
function wholeFilePath(_nodeId: string | null): string {
  return "?depth=2";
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
  const setIds = new Set(sets.map(set => set.nodeId));
  const singles: DiscoveredComponent[] = [];
  for (const component of components) {
    if (component.componentSetId && setIds.has(component.componentSetId)) continue;
    // Published variants often omit component_set_id and only use a Prop=Value name.
    if (!component.componentSetId && setIds.size > 0 && component.name.includes("=")) continue;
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

interface ComponentLists {
  components: LibraryComponent[];
  sets: LibraryComponent[];
}

async function localComponents(
  file: unknown,
  get: (path: string) => Promise<unknown>,
): Promise<ComponentLists> {
  const found: ComponentLists = { components: [], sets: [] };
  const queue: string[] = [];
  const queued = new Set<string>();
  const enqueue = (id: string) => {
    if (!id || queued.has(id)) return;
    queued.add(id);
    queue.push(id);
  };
  addFileMaps(file, found);
  absorbNode(asRecord(file)?.document, found, enqueue);

  while (queue.length > 0) {
    const batch = queue.splice(0, STRUCTURE_BATCH);
    const ids = batch.map(id => encodeURIComponent(id)).join(",");
    // depth=1 counts from the container, so only its immediate children come back.
    // Component interiors and variant layers stay out of this payload.
    const body = await get(`/nodes?ids=${ids}&depth=1`);
    addFileMaps(body, found);
    const nodes = asRecord(asRecord(body)?.nodes) ?? {};
    for (const value of Object.values(nodes)) {
      const entry = asRecord(value);
      addFileMaps(entry, found);
      absorbNode(asRecord(entry?.document), found, enqueue);
    }
  }
  return found;
}

function addFileMaps(body: unknown, found: ComponentLists) {
  const root = asRecord(body);
  if (!root) return;
  found.components.push(...mapFileComponentRecord(root.components));
  found.sets.push(...mapFileComponentRecord(root.componentSets));
}

function mapFileComponentRecord(value: unknown): LibraryComponent[] {
  const record = asRecord(value);
  if (!record) return [];
  const items: LibraryComponent[] = [];
  for (const [nodeId, entry] of Object.entries(record)) {
    const row = asRecord(entry);
    const name = text(row?.name);
    // Remote rows are mains from another file, referenced by instances here.
    if (!nodeId || !name || row?.remote === true) continue;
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

function absorbNode(
  node: unknown,
  found: ComponentLists,
  enqueue: (id: string) => void,
) {
  const row = asRecord(node);
  if (!row) return;
  const type = text(row.type);
  const nodeId = text(row.id);
  const name = text(row.name);
  if (type === "COMPONENT_SET") {
    if (nodeId && name) found.sets.push({ nodeId, name, description: text(row.description) });
    return;
  }
  if (type === "COMPONENT") {
    if (nodeId && name) {
      found.components.push({
        nodeId,
        name,
        description: text(row.description),
        componentSetId: text(row.componentSetId) || undefined,
      });
    }
    return;
  }
  if (!CONTAINER_TYPES.has(type)) return;
  if (Array.isArray(row.children)) {
    for (const child of row.children) absorbNode(child, found, enqueue);
    return;
  }
  // Children were cut off by depth. An empty container comes back as children: [].
  if (nodeId && type !== "DOCUMENT") enqueue(nodeId);
}

/** Published rows win on a shared node id. Local rows fill ids the library left out. */
function mergeLibrary(published: LibraryComponent[], local: LibraryComponent[]): LibraryComponent[] {
  const seen = new Set<string>();
  const out: LibraryComponent[] = [];
  for (const item of [...published, ...local]) {
    if (!item.nodeId || seen.has(item.nodeId)) continue;
    seen.add(item.nodeId);
    out.push(item);
  }
  return out;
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
