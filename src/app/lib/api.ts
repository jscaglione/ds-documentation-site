import { supabase, isSupabaseConfigured, Profile, UserRole } from "./supabase";
import { embedPreviewStoragePath } from "./figma/embedPreview";
import type { AddedNavItem, FigmaBlock, StorybookBlock } from "../contexts/EditModeContext";
import type { DiscoverResult, PreviewComponent } from "./figma/discover";
import { saveDocComponentProseTo, type ImportedProse } from "./docComponentProse";
import {
  AI_ASSIST_SETTING_KEYS,
  DEFAULT_AI_ASSIST_SETTINGS,
  parseAiAssistSettings,
  serializeAiAssistSettings,
  type AiAssistSettings,
  type AiAssistStatus,
  type GeneratedDocCopy,
} from "./aiAssist";

export type {
  DiscoveredComponent,
  DiscoveredStyle,
  DiscoverResult,
  PreviewComponent,
  TokenKind,
  VariantProp,
} from "./figma/discover";

// ─── Edge function plumbing ──────────────────────────────────────────────────

/**
 * supabase.functions.invoke() surfaces non-2xx responses as an opaque
 * FunctionsHttpError; the useful message is in the un-read response body.
 */
async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");

  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;

  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    const status = typeof ctx.status === "number" ? ctx.status : 0;
    const retryAfter = typeof ctx.headers?.get === "function" ? ctx.headers.get("retry-after") : null;
    try {
      const payload = await ctx.json() as { error?: string };
      if (payload?.error) throw new Error(withRetryAfter(payload.error, status, retryAfter));
    } catch (e) {
      if (e instanceof Error && e.message) throw e;
    }
    if (status === 429) throw new Error(withRetryAfter("Rate limit reached.", status, retryAfter));
  }
  throw new Error(error.message);
}

/** Append Retry-After when a 429 body does not already say when to retry. */
function withRetryAfter(message: string, status: number, retryAfter: string | null): string {
  const wait = retryAfter?.trim() || "";
  if (status !== 429 || !wait || /retry after/i.test(message)) return message;
  return `${message} Retry after ${wait}.`;
}

// ─── Doc state (the edit-mode CMS payload) ───────────────────────────────────

export interface DocState {
  edits: Record<string, string>;
  hiddenToc: string[];
  hiddenNav: string[];
  addedNav: AddedNavItem[];
  figmaBlocks: FigmaBlock[];
  storybookBlocks: StorybookBlock[];
}

export const EMPTY_DOC_STATE: DocState = {
  edits: {},
  hiddenToc: [],
  hiddenNav: [],
  addedNav: [],
  figmaBlocks: [],
  storybookBlocks: [],
};

function mapDocRow(data: {
  edits?: DocState["edits"];
  hidden_toc?: string[];
  hidden_nav?: string[];
  added_nav?: AddedNavItem[];
  figma_blocks?: FigmaBlock[];
  storybook_blocks?: StorybookBlock[];
}): DocState {
  return {
    edits: data.edits ?? {},
    hiddenToc: data.hidden_toc ?? [],
    hiddenNav: data.hidden_nav ?? [],
    addedNav: data.added_nav ?? [],
    figmaBlocks: data.figma_blocks ?? [],
    storybookBlocks: data.storybook_blocks ?? [],
  };
}

export async function loadDocState(): Promise<DocState> {
  if (!supabase) return EMPTY_DOC_STATE;

  const full = await supabase
    .from("doc_state")
    .select("edits, hidden_toc, hidden_nav, added_nav, figma_blocks, storybook_blocks")
    .eq("id", "global")
    .single();

  if (!full.error && full.data) return mapDocRow(full.data);

  // Column missing until the storybook_blocks migration is applied.
  const legacy = await supabase
    .from("doc_state")
    .select("edits, hidden_toc, hidden_nav, added_nav, figma_blocks")
    .eq("id", "global")
    .single();

  if (legacy.error || !legacy.data) return EMPTY_DOC_STATE;
  return mapDocRow(legacy.data);
}

export async function saveDocState(state: DocState): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");

  const { error } = await supabase
    .from("doc_state")
    .update({
      edits: state.edits,
      hidden_toc: state.hiddenToc,
      hidden_nav: state.hiddenNav,
      added_nav: state.addedNav,
      figma_blocks: state.figmaBlocks,
      storybook_blocks: state.storybookBlocks,
    })
    .eq("id", "global");

  if (error) throw new Error(error.message);
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function listProfiles(): Promise<Profile[]> {
  if (!supabase) return [];
  const full = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at, approval_status, approved_at, approved_by")
    .order("created_at", { ascending: true });
  if (!full.error) {
    return ((full.data ?? []) as Profile[]).map(row => ({
      ...row,
      approval_status: row.approval_status ?? "approved",
    }));
  }

  const legacy = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at")
    .order("created_at", { ascending: true });
  if (legacy.error) throw new Error(legacy.error.message);
  return ((legacy.data ?? []) as Omit<Profile, "approval_status">[]).map(row => ({
    ...row,
    approval_status: "approved" as const,
  }));
}

export async function updateProfile(
  id: string,
  patch: { name?: string; role?: UserRole },
): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase.from("profiles").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}

export function inviteUser(input: { email: string; name: string; role: UserRole }) {
  return invoke<{ id: string }>("admin-users", {
    action: "invite",
    ...input,
    redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}login`,
  });
}

export function deleteUser(id: string) {
  return invoke<{ ok: true }>("admin-users", { action: "delete", id });
}

export function approveUser(input: { id: string; role?: UserRole }) {
  return invoke<{ ok: true; id: string; role: UserRole; approval_status: "approved" }>("admin-users", {
    action: "approve",
    id: input.id,
    role: input.role ?? "viewer",
  });
}

export function rejectUser(id: string) {
  return invoke<{ ok: true; id: string; approval_status: "rejected" }>("admin-users", {
    action: "reject",
    id,
  });
}

// ─── Service credentials ─────────────────────────────────────────────────────

export const BUILTIN_SERVICES = ["figma", "anthropic", "openai"] as const;
export type BuiltinService = (typeof BUILTIN_SERVICES)[number];

const BUILTIN_SERVICE_SET = new Set<string>(BUILTIN_SERVICES);
const RESERVED_SERVICES = new Set<string>([...BUILTIN_SERVICES, "supabase"]);

export function isBuiltinService(service: string): boolean {
  return BUILTIN_SERVICE_SET.has(service);
}

export function slugifyService(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export interface CredentialStatus {
  service: string;
  last4: string;
  configured: boolean;
  updated_at: string;
  label: string;
  description: string;
  docs_url: string;
}

type CredentialRow = {
  service: string;
  last4: string;
  configured: boolean;
  updated_at: string;
  label?: string;
  description?: string;
  docs_url?: string;
};

function mapCredential(row: CredentialRow): CredentialStatus {
  return {
    service: row.service,
    last4: row.last4,
    configured: row.configured,
    updated_at: row.updated_at,
    label: row.label || row.service,
    description: row.description ?? "",
    docs_url: row.docs_url ?? "",
  };
}

export async function listCredentials(): Promise<Record<string, CredentialStatus>> {
  if (!supabase) return {};

  const full = await supabase
    .from("service_credentials")
    .select("service, last4, configured, updated_at, label, description, docs_url");

  const result = !full.error
    ? full
    : await supabase
        .from("service_credentials")
        .select("service, last4, configured, updated_at");

  if (result.error) throw new Error(result.error.message);

  return Object.fromEntries(
    (result.data ?? []).map(row => {
      const mapped = mapCredential(row as CredentialRow);
      return [mapped.service, mapped];
    }),
  );
}

export async function setCredential(service: string, secret: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase
    .from("service_credentials")
    .update({ secret, last4: secret.slice(-4) })
    .eq("service", service);
  if (error) throw new Error(error.message);
}

export function revokeCredential(service: string) {
  return setCredential(service, "");
}

export async function createCredential(input: {
  label: string;
  secret?: string;
  description?: string;
  docsUrl?: string;
  existing?: Iterable<string>;
}): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured");

  const label = input.label.trim();
  if (!label) throw new Error("Give the application a name");

  const service = slugifyService(label);
  if (!service) throw new Error("Use a name with letters or numbers");
  if (RESERVED_SERVICES.has(service)) {
    throw new Error(`“${service}” is reserved. Pick a different name.`);
  }
  if (input.existing && [...input.existing].includes(service)) {
    throw new Error(`An application named “${service}” already exists`);
  }

  const secret = input.secret?.trim() ?? "";
  const { error } = await supabase.from("service_credentials").insert({
    service,
    secret,
    last4: secret.slice(-4),
    label,
    description: input.description?.trim() ?? "",
    docs_url: input.docsUrl?.trim() ?? "",
  });
  if (error) {
    if (/column|schema cache|does not exist/i.test(error.message)) {
      throw new Error("Apply the latest migration (supabase db push) to add custom applications");
    }
    if (error.code === "23505") {
      throw new Error(`An application named “${service}” already exists`);
    }
    throw new Error(error.message);
  }
  return service;
}

export async function deleteCredential(service: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  if (isBuiltinService(service)) {
    throw new Error("Built-in integrations cannot be removed");
  }
  const { error } = await supabase
    .from("service_credentials")
    .delete()
    .eq("service", service);
  if (error) throw new Error(error.message);
}

// ─── Figma (via the figma-proxy Edge Function) ───────────────────────────────

export function figmaFetchNode(url: string) {
  return invoke<unknown>("figma-proxy", { action: "node", url });
}

export interface FigmaPreviewExportResult {
  stored: { nodeId: string; path: string }[];
  missing: string[];
  remainingNodeIds: string[];
}

/** Export PNG previews through figma-proxy and cache them in figma-assets. Editors only. */
export function figmaExportPreview(input: {
  url: string;
  nodeIds?: string[];
  nodeType?: string;
  variantNodeIds?: string[];
  defaultVariantNodeId?: string | null;
}) {
  return invoke<FigmaPreviewExportResult>("figma-proxy", {
    action: "preview",
    url: input.url,
    nodeIds: input.nodeIds,
    nodeType: input.nodeType,
    variantNodeIds: input.variantNodeIds,
    defaultVariantNodeId: input.defaultVariantNodeId ?? undefined,
  });
}

/** Cheap check of the saved Figma token. The proxy calls GET /v1/me. */
export function figmaTestToken() {
  return invoke<{ id: string; handle: string; email: string }>("figma-proxy", { action: "me" });
}

/** List components and styles in a Figma file. Does not write anything. */
export function figmaDiscover(url: string) {
  return invoke<DiscoverResult>("figma-import", { action: "discover", url });
}

/** Metadata for the selected nodes, with draft titles that avoid existing names. */
export function figmaPreview(input: {
  url: string;
  nodeIds: string[];
  reservedDisplayNames?: string[];
  reservedSlugs?: string[];
}) {
  return invoke<{ components: PreviewComponent[] }>("figma-import", {
    action: "preview",
    url: input.url,
    nodeIds: input.nodeIds,
    reservedDisplayNames: input.reservedDisplayNames,
    reservedSlugs: input.reservedSlugs,
  });
}

/** Signed URL for a thumbnail already stored for this Figma node. No Figma call. */
export async function loadStoredThumbnailByNode(nodeId: string): Promise<string | null> {
  if (!supabase || !nodeId) return null;
  const { data, error } = await supabase
    .from("doc_component_assets")
    .select("storage_path")
    .eq("figma_node_id", nodeId)
    .eq("kind", "thumbnail")
    .limit(1);
  if (error || !data?.[0]) return null;
  const signed = await supabase.storage.from("figma-assets").createSignedUrl(data[0].storage_path as string, 60 * 60);
  return signed.data?.signedUrl ?? null;
}

async function signedStorageUrl(path: string): Promise<string | null> {
  if (!supabase) return null;
  const downloaded = await supabase.storage.from("figma-assets").download(path);
  if (downloaded.error || !downloaded.data) return null;
  const signed = await supabase.storage.from("figma-assets").createSignedUrl(path, 60 * 60);
  return signed.data?.signedUrl ?? URL.createObjectURL(downloaded.data);
}

/**
 * Cached per-page embed preview, then a published component thumbnail for the
 * same node. Never calls Figma or figma-proxy.
 */
export async function loadStoredEmbedPreview(fileKey: string | null, nodeId: string): Promise<string | null> {
  if (!nodeId) return null;
  if (fileKey) {
    const path = embedPreviewStoragePath(fileKey, nodeId);
    const embed = await signedStorageUrl(path);
    if (embed) return embed;
  }
  return loadStoredThumbnailByNode(nodeId);
}

// ─── AI documentation drafts ─────────────────────────────────────────────────

export function aiGenerateDoc(block: {
  nodeName?: string;
  nodeType?: string;
  nodeDescription?: string;
  props?: { name: string; type: string; defaultValue?: string; options?: string[] }[];
  componentProps?: { name: string; type: string; defaultValue?: string; options?: string[] }[];
  pageTitle?: string;
  designSystem?: string;
  section?: string;
  existingCopy?: Record<string, string>;
  targetSections?: string[];
  extraInstructions?: string;
}) {
  return invoke<GeneratedDocCopy>("ai-generate", block);
}

export function aiAssistStatus() {
  return invoke<AiAssistStatus>("ai-generate", { action: "status" });
}

export async function loadAiAssistSettings(): Promise<AiAssistSettings> {
  if (!supabase) return DEFAULT_AI_ASSIST_SETTINGS;
  try {
    const { data, error } = await supabase
      .from("site_settings")
      .select("key, value")
      .in("key", Object.values(AI_ASSIST_SETTING_KEYS));
    if (error || !data) return DEFAULT_AI_ASSIST_SETTINGS;
    const rows: Record<string, string | null> = {};
    for (const row of data) {
      rows[row.key as string] = typeof row.value === "string" ? row.value : null;
    }
    return parseAiAssistSettings(rows);
  } catch {
    return DEFAULT_AI_ASSIST_SETTINGS;
  }
}

export async function saveAiAssistSettings(settings: AiAssistSettings): Promise<void> {
  const rows = serializeAiAssistSettings(settings);
  for (const [key, value] of Object.entries(rows)) {
    await saveSiteSetting(key, value);
  }
}

// ─── Site settings ───────────────────────────────────────────────────────────

export const STORYBOOK_URL_KEY = "storybook_url";

/**
 * Public read of one setting. Missing table (migration not applied yet) and
 * any other read error resolve to null so the docs still render.
 */
export async function loadSiteSetting(key: string): Promise<string | null> {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();

    if (error || !data) return null;
    const value = typeof data.value === "string" ? data.value.trim() : "";
    return value || null;
  } catch {
    return null;
  }
}

export async function saveSiteSetting(key: string, value: string | null): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");

  const { error } = await supabase
    .from("site_settings")
    .upsert({ key, value }, { onConflict: "key" });

  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /site_settings/i.test(error.message);
    throw new Error(missing
      ? "The site settings table is not available yet. Apply the latest Supabase migration, then try again."
      : error.message);
  }
}

// ─── Imported Figma components ───────────────────────────────────────────────

export type PublishStatus = "draft" | "published";
export type DesignTokenType = "color" | "typography" | "spacing" | "effect";
export type ImportRunStatus = "running" | "succeeded" | "failed" | "rate_limited";
export type ComponentAssetKind = "image" | "thumbnail" | "svg";

export interface DocComponentContent {
  description?: string;
  body?: string;
}

export interface DocComponent {
  id: string;
  slug: string;
  name: string;
  displayName: string;
  status: PublishStatus;
  publishedAt: string | null;
  figmaSourceId: string | null;
  figmaNodeId: string | null;
  content: DocComponentContent;
  props: unknown[];
  variants: unknown[];
  createdAt: string;
  updatedAt: string;
  syncStatus: "unknown" | "in_sync" | "changes" | "removed" | null;
  lastCheckedAt: string | null;
}

export type DocComponentLoad =
  | { state: "unconfigured" }
  | { state: "unavailable" }
  | { state: "not-found" }
  | { state: "ready"; component: DocComponent };

interface DocComponentRow {
  id: string;
  slug: string;
  name: string;
  display_name: string;
  status: PublishStatus;
  published_at: string | null;
  figma_source_id: string | null;
  figma_node_id: string | null;
  content: DocComponentContent | null;
  props: unknown[] | null;
  variants: unknown[] | null;
  created_at: string;
  updated_at: string;
  sync_status?: DocComponent["syncStatus"];
  last_checked_at?: string | null;
}

function mapDocComponent(row: DocComponentRow): DocComponent {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    displayName: row.display_name,
    status: row.status,
    publishedAt: row.published_at,
    figmaSourceId: row.figma_source_id,
    figmaNodeId: row.figma_node_id,
    content: row.content ?? {},
    props: row.props ?? [],
    variants: row.variants ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncStatus: row.sync_status ?? null,
    lastCheckedAt: row.last_checked_at ?? null,
  };
}

/** One imported component page. Drafts come back only for editors, via RLS. */
export async function loadDocComponentBySlug(slug: string): Promise<DocComponentLoad> {
  if (!supabase) return { state: "unconfigured" };

  const columns = "id, slug, name, display_name, status, published_at, figma_source_id, figma_node_id, content, props, variants, created_at, updated_at";
  const full = await supabase
    .from("doc_components")
    .select(`${columns}, sync_status, last_checked_at`)
    .eq("slug", slug)
    .maybeSingle();
  const missingColumn = full.error && /sync_status|last_checked_at|column/i.test(full.error.message);
  const { data, error } = missingColumn
    ? await supabase.from("doc_components").select(columns).eq("slug", slug).maybeSingle()
    : full;

  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /doc_components/i.test(error.message);
    if (missing) return { state: "unavailable" };
    throw new Error(error.message);
  }
  if (!data) return { state: "not-found" };
  return { state: "ready", component: mapDocComponent(data as DocComponentRow) };
}

export interface FigmaImportReport {
  runId: string | null;
  status: "succeeded" | "rate_limited" | "failed";
  retryAfter: string | null;
  remainingNodeIds: string[];
  created: { nodeId: string; name: string; displayName: string; slug: string }[];
  renamed: { nodeId: string; name: string; displayName: string; slug: string }[];
  skipped: { nodeId: string; name: string; reason: string }[];
  failed: { nodeId: string; name: string; error: string }[];
  tokensCreated: number;
  tokensSkipped: number;
  imagesStored: number;
}

export interface DiscardDraftsResult {
  discardedComponents: number;
  discardedTokens: number;
  removedFiles: number;
  skippedPublished: number;
}

/** Deletes drafts only. Published rows are rejected by the edge function. */
export function figmaDiscardDrafts(input: {
  componentIds?: string[];
  tokenIds?: string[];
  runIds?: string[];
}) {
  return invoke<DiscardDraftsResult>("figma-import", {
    action: "discard",
    componentIds: input.componentIds,
    tokenIds: input.tokenIds,
    runIds: input.runIds,
  });
}

export function figmaImport(input: {
  url: string;
  nodeIds: string[];
  styles: { nodeId: string; name: string; description: string; tokenType: string }[];
  reservedDisplayNames?: string[];
  reservedSlugs?: string[];
}) {
  return invoke<FigmaImportReport>("figma-import", {
    action: "import",
    url: input.url,
    nodeIds: input.nodeIds,
    styles: input.styles,
    reservedDisplayNames: input.reservedDisplayNames,
    reservedSlugs: input.reservedSlugs,
  });
}

export interface ComponentThumbnail {
  url: string | null;
  width: number | null;
  height: number | null;
}

/** Signed URL for a stored thumbnail. The bucket stays private. */
export async function loadComponentThumbnails(componentId: string): Promise<ComponentThumbnail[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("doc_component_assets")
    .select("storage_path, width, height")
    .eq("component_id", componentId)
    .eq("kind", "thumbnail");
  if (error || !data) return [];
  const thumbs: ComponentThumbnail[] = [];
  for (const row of data) {
    const signed = await supabase.storage.from("figma-assets").createSignedUrl(row.storage_path, 60 * 60);
    thumbs.push({
      url: signed.data?.signedUrl ?? null,
      width: typeof row.width === "number" ? row.width : null,
      height: typeof row.height === "number" ? row.height : null,
    });
  }
  return thumbs;
}

/**
 * Saves the page title and prose. Reads `content` first and writes `description`
 * and `body` back onto that object, so other content keys stay. Slug, name,
 * props, variants, and publish status are not in the update.
 */
export async function saveDocComponentProse(id: string, prose: ImportedProse): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  const client = supabase;
  await saveDocComponentProseTo({
    async readContent(componentId) {
      const { data, error } = await client
        .from("doc_components")
        .select("content")
        .eq("id", componentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.content;
    },
    async writeUpdate(componentId, update) {
      const { error } = await client
        .from("doc_components")
        .update(update)
        .eq("id", componentId);
      if (error) throw new Error(error.message);
    },
  }, id, prose);
}

export async function setDocComponentPublished(id: string, published: boolean): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase
    .from("doc_components")
    .update({
      status: published ? "published" : "draft",
      published_at: published ? new Date().toISOString() : null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export interface DraftComponentSummary {
  id: string;
  slug: string;
  displayName: string;
  importRunId: string | null;
  sourceId: string | null;
  syncStatus: DocComponent["syncStatus"];
  lastCheckedAt: string | null;
}

export interface DraftTokenSummary {
  id: string;
  name: string;
  collection: string;
  tokenType: string;
  importRunId: string | null;
}

export async function listDraftComponents(): Promise<DraftComponentSummary[]> {
  if (!supabase) return [];
  const full = await supabase
    .from("doc_components")
    .select("id, slug, display_name, import_run_id, figma_source_id, sync_status, last_checked_at")
    .eq("status", "draft")
    .order("display_name", { ascending: true });
  const missingColumn = full.error && /import_run_id|sync_status|column/i.test(full.error.message);
  const { data, error } = missingColumn
    ? await supabase.from("doc_components").select("id, slug, display_name").eq("status", "draft").order("display_name", { ascending: true })
    : full;
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /doc_components/i.test(error.message);
    if (missing) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map(row => ({
    id: row.id as string,
    slug: row.slug as string,
    displayName: row.display_name as string,
    importRunId: "import_run_id" in row ? (row.import_run_id as string | null) : null,
    sourceId: "figma_source_id" in row ? (row.figma_source_id as string | null) : null,
    syncStatus: "sync_status" in row ? (row.sync_status as DocComponent["syncStatus"]) : null,
    lastCheckedAt: "last_checked_at" in row ? (row.last_checked_at as string | null) : null,
  }));
}

export interface ResyncChange {
  field: string;
  before: string;
  after: string;
  applies: boolean;
}

export interface ComponentResyncDiff {
  id: string;
  nodeId: string;
  displayName: string;
  syncStatus: "in_sync" | "changes" | "removed";
  changes: ResyncChange[];
}

export interface TokenResyncDiff {
  id: string;
  name: string;
  nodeId: string;
  syncStatus: "in_sync" | "changes" | "removed";
  changes: ResyncChange[];
}

export interface ResyncCheckResult {
  components: ComponentResyncDiff[];
  tokens: TokenResyncDiff[];
  retryAfter: string | null;
  remainingNodeIds: string[];
}

export function figmaResyncCheck(input: {
  componentIds?: string[];
  tokenIds?: string[];
  sourceId?: string;
}) {
  return invoke<ResyncCheckResult>("figma-import", { action: "resync-check", ...input });
}

export function figmaResyncApply(input: {
  components?: { id: string; fields: string[] }[];
  tokens?: { id: string; fields: string[] }[];
}) {
  return invoke<{ applied: number; removed: number; retryAfter: string | null; remainingNodeIds: string[] }>(
    "figma-import",
    { action: "resync-apply", components: input.components, tokens: input.tokens },
  );
}

export interface DesignToken {
  id: string;
  name: string;
  collection: string;
  tokenType: string;
  value: unknown;
  mode: string;
  status: PublishStatus;
  syncStatus: string | null;
  removedInFigmaAt: string | null;
}

/** Published tokens for everyone. Editors also receive drafts, via RLS. */
export async function listDesignTokens(types: string[]): Promise<DesignToken[]> {
  if (!supabase || types.length === 0) return [];
  const columns = "id, name, collection, token_type, value, mode, status";
  const full = await supabase
    .from("design_tokens")
    .select(`${columns}, sync_status, removed_in_figma_at`)
    .in("token_type", types)
    .order("collection", { ascending: true })
    .order("name", { ascending: true });
  const missingColumn = full.error && /sync_status|removed_in_figma_at|column/i.test(full.error.message);
  const { data, error } = missingColumn
    ? await supabase.from("design_tokens").select(columns).in("token_type", types).order("collection", { ascending: true }).order("name", { ascending: true })
    : full;
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /design_tokens/i.test(error.message);
    if (missing) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map(row => ({
    id: row.id as string,
    name: row.name as string,
    collection: (row.collection as string) ?? "",
    tokenType: row.token_type as string,
    value: row.value,
    mode: (row.mode as string) ?? "",
    status: row.status as PublishStatus,
    syncStatus: "sync_status" in row ? (row.sync_status as string | null) : null,
    removedInFigmaAt: "removed_in_figma_at" in row ? (row.removed_in_figma_at as string | null) : null,
  }));
}

export async function listDraftTokens(): Promise<DraftTokenSummary[]> {
  if (!supabase) return [];
  const full = await supabase
    .from("design_tokens")
    .select("id, name, collection, token_type, import_run_id")
    .eq("status", "draft")
    .order("name", { ascending: true });
  const missingColumn = full.error && /import_run_id|column/i.test(full.error.message);
  const { data, error } = missingColumn
    ? await supabase.from("design_tokens").select("id, name, collection, token_type").eq("status", "draft").order("name", { ascending: true })
    : full;
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /design_tokens/i.test(error.message);
    if (missing) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map(row => ({
    id: row.id as string,
    name: row.name as string,
    collection: (row.collection as string) ?? "",
    tokenType: row.token_type as string,
    importRunId: "import_run_id" in row ? (row.import_run_id as string | null) : null,
  }));
}

export interface DocComponentSearchRow {
  slug: string;
  display_name: string;
  content: unknown;
  props: unknown;
  variants: unknown;
  status?: string;
}

/**
 * Rows for component search. An unset project, a missing table, or an empty
 * list all come back as `[]` so search can keep running on the local nav.
 */
export async function listDocComponentsForSearch(): Promise<DocComponentSearchRow[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("doc_components")
      .select("slug, display_name, content, props, variants, status")
      .order("display_name", { ascending: true })
      .limit(1000);
    if (error || !Array.isArray(data)) return [];
    return data as DocComponentSearchRow[];
  } catch {
    return [];
  }
}

export async function publishDocComponents(ids: string[]): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  if (ids.length === 0) return;
  const { error } = await supabase
    .from("doc_components")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
    })
    .in("id", ids);
  if (error) throw new Error(error.message);
}

export { isSupabaseConfigured };
