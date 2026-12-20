// Discovery, preview, and import. Editors and admins only.
// Reads the Figma token on the server. Import writes drafts and thumbnails.
// A 429 stops the run, stores what finished, and returns the node ids still left.

import {
  discoverFigmaFile, FigmaRequestError, previewFigmaNodes,
} from "../_shared/discover.ts";
import { figmaErrorHeaders } from "../_shared/figmaApiError.ts";
import { planDiscard } from "../_shared/discardPlan.ts";
import {
  collectNodeSummaries, componentApplyUpdate, diffComponent, diffToken, tokenApplyUpdate,
  type LiveStyle, type StoredComponentSync, type StoredTokenSync,
} from "../_shared/resync.ts";
import {
  fetchComponentImages, ImportRequestError, mapStylesToTokenDrafts, tokenIdentity,
} from "../_shared/importPlan.ts";
import { fetchStyleNodeValues } from "../_shared/styleValue.ts";
import { parseFigmaUrl } from "../_shared/parseFigmaUrl.ts";
import { privilegedAccess } from "../_shared/accountApproval.ts";
import {
  adminClient, corsHeaders, fail, getCaller, getSecret, json, type Caller,
} from "../_shared/util.ts";

interface StyleInput {
  nodeId?: string;
  name?: string;
  description?: string;
  tokenType?: string;
}

interface Body {
  action?: "discover" | "preview" | "import" | "discard" | "resync-check" | "resync-apply";
  sourceId?: string;
  components?: { id?: string; fields?: string[] }[];
  tokens?: { id?: string; fields?: string[] }[];
  url?: string;
  nodeIds?: string[];
  styles?: StyleInput[];
  reservedDisplayNames?: string[];
  reservedSlugs?: string[];
  componentIds?: string[];
  tokenIds?: string[];
  runIds?: string[];
}

interface ReportItem {
  nodeId: string;
  name: string;
  displayName: string;
  slug: string;
}

interface ImportReport {
  runId: string | null;
  status: "succeeded" | "rate_limited" | "failed";
  retryAfter: string | null;
  remainingNodeIds: string[];
  created: ReportItem[];
  renamed: ReportItem[];
  skipped: { nodeId: string; name: string; reason: string }[];
  failed: { nodeId: string; name: string; error: string }[];
  tokensCreated: number;
  tokensSkipped: number;
  imagesStored: number;
}

const RESERVED_CAP = 500;

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, "Use POST", 405);

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return fail(req, "Invalid JSON body");
  }

  const caller = await getCaller(req);
  const access = privilegedAccess(caller, "edit");
  if (!access.ok) {
    if (access.status === 401) return fail(req, "Sign in to import from Figma.", 401);
    if (access.message === "Editor access required") {
      return fail(req, "Only an editor or admin can import from Figma", 403);
    }
    return fail(req, access.message, access.status);
  }

  if (body.action === "discard") return discardDrafts(req, body);
  if (body.action === "resync-check") return resyncCheck(req, body);
  if (body.action === "resync-apply") return resyncApply(req, body);

  const parsed = body.url ? parseFigmaUrl(body.url) : null;
  if (!parsed) return fail(req, "Could not parse Figma URL");

  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);

  try {
    if (body.action === "discover") {
      // A copied Figma URL includes node-id. That selects a layer in the editor.
      // Discovery still lists every component in the file.
      return json(req, await discoverFigmaFile(parsed.fileKey, token, fetch, parsed.nodeId));
    }

    if (body.action === "preview") {
      const nodeIds = stringList(body.nodeIds);
      if (nodeIds.length > 200) return fail(req, "Select at most 200 components at a time");
      const taken = await takenNames(req, body);
      if (taken instanceof Response) return taken;
      return json(req, { components: await previewFigmaNodes(parsed.fileKey, nodeIds, taken, token) });
    }

    if (body.action === "import") {
      return await runImport(req, body, parsed, token, caller);
    }

    return fail(req, `Unknown action: ${body.action ?? ""}`);
  } catch (error) {
    const rate = rateLimitOf(error);
    if (rate) return fail(req, rate.message, 429, figmaErrorHeaders(rate.retryAfter));
    if (error instanceof FigmaRequestError || error instanceof ImportRequestError) {
      return fail(req, error.message, error.status, figmaErrorHeaders(error.retryAfter));
    }
    throw error;
  }
});

async function runImport(
  req: Request,
  body: Body,
  parsed: { fileKey: string; nodeId: string | null },
  token: string,
  caller: Caller,
): Promise<Response> {
  const nodeIds = stringList(body.nodeIds);
  const styles = styleList(body.styles);
  if (nodeIds.length === 0 && styles.length === 0) return fail(req, "Nothing selected");
  if (nodeIds.length > 200) return fail(req, "Select at most 200 components at a time");

  const taken = await takenNames(req, body);
  if (taken instanceof Response) return taken;

  const sourceId = await reuseSource(parsed.fileKey, parsed.nodeId, body.url ?? "", caller?.id ?? null);
  const runId = await startRun(sourceId, caller?.id ?? null);
  const report = emptyReport(runId);

  try {
    const existing = await componentsForSource(sourceId);
    const haveImage = await thumbnailNodes(existing.map(row => row.id));
    const existingIds = new Set(existing.map(row => row.figma_node_id));
    const freshIds = nodeIds.filter(id => !existingIds.has(id));
    const imageTargets: ImageTarget[] = [];

    for (const row of existing) {
      if (!nodeIds.includes(row.figma_node_id)) continue;
      report.skipped.push({
        nodeId: row.figma_node_id,
        name: row.display_name,
        reason: "Already imported. The page was left as it is.",
      });
      if (!haveImage.has(`${row.id}:${row.figma_node_id}`)) {
        imageTargets.push({
          componentId: row.id,
          nodeId: row.figma_node_id,
          width: null,
          height: null,
        });
      }
    }

    let previews;
    try {
      previews = freshIds.length
        ? await previewFigmaNodes(parsed.fileKey, freshIds, taken, token)
        : [];
    } catch (error) {
      const rate = rateLimitOf(error);
      if (!rate) throw error;
      report.status = "rate_limited";
      report.retryAfter = rate.retryAfter;
      report.remainingNodeIds = freshIds;
      await finishRun(runId, report, rate.message);
      return json(req, report);
    }

    for (const item of previews) {
      const { data, error } = await adminClient()
        .from("doc_components")
        .insert({
          slug: item.slug,
          name: item.name,
          display_name: item.displayName,
          status: "draft",
          figma_source_id: sourceId,
          figma_node_id: item.nodeId,
          content: { description: item.description, body: "" },
          props: item.variantProps,
          variants: [],
          import_run_id: runId,
          figma_snapshot: {
            name: item.name,
            description: item.description,
            variantProps: item.variantProps,
            width: item.width,
            height: item.height,
            imageHash: null,
          },
          sync_status: "in_sync",
          last_checked_at: new Date().toISOString(),
          created_by: caller?.id ?? null,
        })
        .select("id")
        .single();
      if (error || !data) {
        report.failed.push({
          nodeId: item.nodeId,
          name: item.name,
          error: error?.message ?? "Could not save the draft",
        });
        continue;
      }
      const saved: ReportItem = {
        nodeId: item.nodeId,
        name: item.name,
        displayName: item.displayName,
        slug: item.slug,
      };
      report.created.push(saved);
      if (item.renamed) report.renamed.push(saved);
      imageTargets.push({
        componentId: data.id as string,
        nodeId: item.nodeId,
        width: item.width,
        height: item.height,
      });
    }

    const tokenDrafts = mapStylesToTokenDrafts(styles);
    const existingTokens = await tokenKeys(sourceId);
    const freshTokens = tokenDrafts.filter(draft => !existingTokens.has(tokenIdentity(draft)));
    const styleRead = freshTokens.length === 0
      ? { values: [], missingNodeIds: [], rateLimited: null }
      : await fetchStyleNodeValues(parsed.fileKey, freshTokens.map(draft => ({
        nodeId: draft.nodeId,
        description: draft.description,
        tokenType: draft.tokenType,
      })), token);
    const valueByNode = new Map(styleRead.values.map(value => [value.figmaNodeId, value]));
    const waitingStyles = new Set(styleRead.rateLimited?.remainingNodeIds ?? []);
    for (const draft of tokenDrafts) {
      if (existingTokens.has(tokenIdentity(draft))) {
        report.tokensSkipped += 1;
        report.skipped.push({
          nodeId: draft.nodeId,
          name: draft.collection ? `${draft.collection}/${draft.name}` : draft.name,
          reason: "A token with this name already exists for this file.",
        });
        continue;
      }
      if (waitingStyles.has(draft.nodeId)) continue;
      const { error } = await adminClient().from("design_tokens").insert({
        source_id: sourceId,
        collection: draft.collection,
        name: draft.name,
        token_type: draft.tokenType,
        value: valueByNode.get(draft.nodeId) ?? { figmaNodeId: draft.nodeId, description: draft.description },
        mode: "",
        status: "draft",
        import_run_id: runId,
        figma_snapshot: { description: draft.description, tokenType: draft.tokenType },
        sync_status: "in_sync",
        last_checked_at: new Date().toISOString(),
        created_by: caller?.id ?? null,
      });
      if (error) {
        report.failed.push({ nodeId: draft.nodeId, name: draft.name, error: error.message });
        continue;
      }
      report.tokensCreated += 1;
      existingTokens.add(tokenIdentity(draft));
    }

    if (styleRead.rateLimited) {
      report.status = "rate_limited";
      report.retryAfter = styleRead.rateLimited.retryAfter;
      report.remainingNodeIds = styleRead.rateLimited.remainingNodeIds;
      await finishRun(runId, report, "Figma rate limit reached before every style value was saved.");
      return json(req, report);
    }

    const images = await fetchComponentImages(
      parsed.fileKey,
      imageTargets.map(target => target.nodeId),
      token,
    );
    const byNode = new Map(imageTargets.map(target => [target.nodeId, target]));
    for (const hit of images.urls) {
      const target = byNode.get(hit.nodeId);
      if (!target) continue;
      const stored = await storeThumbnail(target, hit.url);
      if (stored) report.imagesStored += 1;
      else report.failed.push({ nodeId: hit.nodeId, name: hit.nodeId, error: "Could not store the thumbnail" });
    }
    for (const nodeId of images.missing) {
      report.failed.push({ nodeId, name: nodeId, error: "Figma did not return a thumbnail" });
    }

    if (images.rateLimited) {
      report.status = "rate_limited";
      report.retryAfter = images.rateLimited.retryAfter;
      report.remainingNodeIds = images.rateLimited.remainingNodeIds;
      await finishRun(runId, report, "Figma rate limit reached before every thumbnail was saved.");
      return json(req, report);
    }

    report.status = report.failed.length > 0 && report.created.length === 0 && report.tokensCreated === 0
      ? "failed"
      : "succeeded";
    await finishRun(runId, report, null);
    return json(req, report);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed";
    report.status = "failed";
    await finishRun(runId, report, message);
    return json(req, report);
  }
}

interface ImageTarget {
  componentId: string;
  nodeId: string;
  width: number | null;
  height: number | null;
}

async function storeThumbnail(target: ImageTarget, remoteUrl: string): Promise<boolean> {
  const image = await fetch(remoteUrl);
  if (!image.ok) return false;
  const bytes = new Uint8Array(await image.arrayBuffer());
  const path = `${target.componentId}/${target.nodeId.replace(/:/g, "-")}.png`;
  const upload = await adminClient().storage.from("figma-assets").upload(path, bytes, {
    contentType: "image/png",
    upsert: true,
  });
  if (upload.error) return false;
  const { error } = await adminClient().from("doc_component_assets").insert({
    component_id: target.componentId,
    storage_path: path,
    kind: "thumbnail",
    width: target.width,
    height: target.height,
    figma_node_id: target.nodeId,
  });
  return !error || error.code === "23505";
}

async function reuseSource(
  fileKey: string,
  nodeId: string | null,
  url: string,
  createdBy: string | null,
): Promise<string> {
  let query = adminClient().from("figma_sources").select("id").eq("file_key", fileKey);
  query = nodeId ? query.eq("node_id", nodeId) : query.is("node_id", null);
  const found = await query.maybeSingle();
  if (found.error) throw new Error(found.error.message);
  if (found.data?.id) {
    await adminClient().from("figma_sources").update({
      url,
      last_synced_at: new Date().toISOString(),
    }).eq("id", found.data.id);
    return found.data.id as string;
  }
  const inserted = await adminClient().from("figma_sources").insert({
    file_key: fileKey,
    node_id: nodeId,
    url,
    name: sourceName(url),
    last_synced_at: new Date().toISOString(),
    created_by: createdBy,
  }).select("id").single();
  if (inserted.error || !inserted.data) throw new Error(inserted.error?.message ?? "Could not save the Figma source");
  return inserted.data.id as string;
}

function sourceName(url: string): string {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || "Figma file");
  } catch {
    return "Figma file";
  }
}

async function startRun(sourceId: string, createdBy: string | null): Promise<string> {
  const { data, error } = await adminClient().from("figma_import_runs").insert({
    source_id: sourceId,
    status: "running",
    created_by: createdBy,
  }).select("id").single();
  if (error || !data) throw new Error(error?.message ?? "Could not start the import run");
  return data.id as string;
}

async function finishRun(runId: string, report: ImportReport, error: string | null): Promise<void> {
  await adminClient().from("figma_import_runs").update({
    status: report.status === "succeeded" ? "succeeded" : report.status === "rate_limited" ? "rate_limited" : "failed",
    finished_at: new Date().toISOString(),
    component_count: report.created.length,
    asset_count: report.imagesStored,
    token_count: report.tokensCreated,
    error,
    retry_after: report.retryAfter,
    resume: { remainingNodeIds: report.remainingNodeIds },
  }).eq("id", runId);
}

async function componentsForSource(sourceId: string): Promise<{ id: string; figma_node_id: string; display_name: string }[]> {
  const { data, error } = await adminClient()
    .from("doc_components")
    .select("id, figma_node_id, display_name")
    .eq("figma_source_id", sourceId);
  if (error) throw new Error(error.message);
  return (data ?? []).filter(row => typeof row.figma_node_id === "string" && row.figma_node_id) as {
    id: string;
    figma_node_id: string;
    display_name: string;
  }[];
}

async function thumbnailNodes(componentIds: string[]): Promise<Set<string>> {
  const have = new Set<string>();
  if (componentIds.length === 0) return have;
  const { data, error } = await adminClient()
    .from("doc_component_assets")
    .select("component_id, figma_node_id")
    .in("component_id", componentIds)
    .eq("kind", "thumbnail");
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    if (row.component_id && row.figma_node_id) have.add(`${row.component_id}:${row.figma_node_id}`);
  }
  return have;
}

async function tokenKeys(sourceId: string): Promise<Set<string>> {
  const { data, error } = await adminClient()
    .from("design_tokens")
    .select("collection, name")
    .eq("source_id", sourceId);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map(row => tokenIdentity({
    collection: String(row.collection ?? ""),
    name: String(row.name ?? ""),
  })));
}

function emptyReport(runId: string): ImportReport {
  return {
    runId,
    status: "succeeded",
    retryAfter: null,
    remainingNodeIds: [],
    created: [],
    renamed: [],
    skipped: [],
    failed: [],
    tokensCreated: 0,
    tokensSkipped: 0,
    imagesStored: 0,
  };
}

async function resyncCheck(req: Request, body: Body): Promise<Response> {
  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);
  const loaded = await loadSyncRows(req, body);
  if (loaded instanceof Response) return loaded;
  const fileKey = await fileKeyFor(loaded.sourceId);
  if (!fileKey) return fail(req, "These rows are not linked to a Figma file", 400);

  const read = await collectNodeSummaries(fileKey, loaded.components.map(row => row.nodeId), token);
  const liveById = new Map(read.nodes.map(node => [node.nodeId, node]));
  const componentDiffs = [];
  for (const row of loaded.components) {
    if (read.rateLimited?.remainingNodeIds.includes(row.nodeId)) continue;
    const missing = read.missingNodeIds.includes(row.nodeId);
    const live = liveById.get(row.nodeId) ?? null;
    if (!missing && !live) continue;
    const diff = diffComponent(row, missing ? null : live);
    componentDiffs.push(diff);
    await adminClient().from("doc_components").update({
      sync_status: diff.syncStatus,
      last_checked_at: new Date().toISOString(),
      removed_in_figma_at: diff.syncStatus === "removed" ? new Date().toISOString() : null,
    }).eq("id", row.id);
  }

  let tokenDiffs: ReturnType<typeof diffToken>[] = [];
  let tokenRate: NodeReadRate | null = null;
  if (!read.rateLimited) {
    const styles = await fetchStyleIndex(fileKey, loaded.tokens, token);
    tokenRate = styles.rateLimited;
    const byNode = new Map(styles.styles.map(style => [style.nodeId, style]));
    const waiting = new Set(styles.rateLimited?.remainingNodeIds ?? []);
    for (const row of loaded.tokens) {
      const nodeId = row.value.figmaNodeId ?? "";
      if (!nodeId || waiting.has(nodeId)) continue;
      const live = byNode.get(nodeId) ?? null;
      if (!live && !styles.missingNodeIds.includes(nodeId)) continue;
      const diff = diffToken(row, live);
      tokenDiffs.push(diff);
      await adminClient().from("design_tokens").update({
        sync_status: diff.syncStatus,
        last_checked_at: new Date().toISOString(),
        removed_in_figma_at: diff.syncStatus === "removed" ? new Date().toISOString() : null,
      }).eq("id", row.id);
    }
  }

  await recordSyncRun(loaded.sourceId, read.rateLimited || tokenRate ? "rate_limited" : "succeeded", {
    remainingNodeIds: read.rateLimited?.remainingNodeIds ?? [],
  }, read.rateLimited?.retryAfter ?? tokenRate?.retryAfter ?? null);

  return json(req, {
    components: componentDiffs,
    tokens: tokenDiffs,
    retryAfter: read.rateLimited?.retryAfter ?? tokenRate?.retryAfter ?? null,
    remainingNodeIds: read.rateLimited?.remainingNodeIds ?? [],
  });
}

type NodeReadRate = { retryAfter: string | null; remainingNodeIds: string[] };

async function resyncApply(req: Request, body: Body): Promise<Response> {
  const token = await getSecret("figma");
  if (!token) return json(req, { error: "no-token" }, 503);
  const componentChoices = (body.components ?? []).filter(row => typeof row.id === "string").slice(0, 200);
  const tokenChoices = (body.tokens ?? []).filter(row => typeof row.id === "string").slice(0, 200);
  const loaded = await loadSyncRows(req, {
    componentIds: componentChoices.map(row => row.id as string),
    tokenIds: tokenChoices.map(row => row.id as string),
  });
  if (loaded instanceof Response) return loaded;
  const fileKey = await fileKeyFor(loaded.sourceId);
  if (!fileKey) return fail(req, "These rows are not linked to a Figma file", 400);

  const read = await collectNodeSummaries(fileKey, loaded.components.map(row => row.nodeId), token);
  const liveById = new Map(read.nodes.map(node => [node.nodeId, node]));
  let applied = 0;
  let removed = 0;
  const fieldsFor = new Map(componentChoices.map(row => [row.id, row.fields ?? []]));

  for (const row of loaded.components) {
    if (read.rateLimited?.remainingNodeIds.includes(row.nodeId)) continue;
    const live = liveById.get(row.nodeId) ?? null;
    if (!live) {
      await adminClient().from("doc_components").update({
        sync_status: "removed",
        removed_in_figma_at: new Date().toISOString(),
        last_checked_at: new Date().toISOString(),
      }).eq("id", row.id);
      removed += 1;
      continue;
    }
    const { update, refreshThumbnail } = componentApplyUpdate(row, live, fieldsFor.get(row.id) ?? []);
    update.last_checked_at = new Date().toISOString();
    await adminClient().from("doc_components").update(update).eq("id", row.id);
    if (refreshThumbnail) {
      const images = await fetchComponentImages(fileKey, [row.nodeId], token);
      const hit = images.urls[0];
      if (hit) await replaceThumbnail(row.id, row.nodeId, hit.url, live.width, live.height);
      if (images.rateLimited) {
        await recordSyncRun(loaded.sourceId, "rate_limited", {
          remainingNodeIds: images.rateLimited.remainingNodeIds,
        }, images.rateLimited.retryAfter);
        return json(req, {
          applied,
          removed,
          retryAfter: images.rateLimited.retryAfter,
          remainingNodeIds: images.rateLimited.remainingNodeIds,
        });
      }
    }
    applied += 1;
  }

  const styles = read.rateLimited ? null : await fetchStyleIndex(fileKey, loaded.tokens, token);
  if (styles) {
    const byNode = new Map(styles.styles.map(style => [style.nodeId, style]));
    const waiting = new Set(styles.rateLimited?.remainingNodeIds ?? []);
    const tokenFields = new Map(tokenChoices.map(row => [row.id, row.fields ?? []]));
    for (const row of loaded.tokens) {
      const nodeId = row.value.figmaNodeId ?? "";
      if (!nodeId || waiting.has(nodeId)) continue;
      const live = byNode.get(nodeId) ?? null;
      if (!live) {
        if (!styles.missingNodeIds.includes(nodeId)) continue;
        await adminClient().from("design_tokens").update({
          sync_status: "removed",
          removed_in_figma_at: new Date().toISOString(),
          last_checked_at: new Date().toISOString(),
        }).eq("id", row.id);
        removed += 1;
        continue;
      }
      const update = tokenApplyUpdate(row, live, tokenFields.get(row.id) ?? []);
      update.last_checked_at = new Date().toISOString();
      await adminClient().from("design_tokens").update(update).eq("id", row.id);
      applied += 1;
    }
    if (styles.rateLimited) {
      await recordSyncRun(loaded.sourceId, "rate_limited", {
        remainingNodeIds: styles.rateLimited.remainingNodeIds,
      }, styles.rateLimited.retryAfter);
      return json(req, {
        applied,
        removed,
        retryAfter: styles.rateLimited.retryAfter,
        remainingNodeIds: styles.rateLimited.remainingNodeIds,
      });
    }
  }

  await recordSyncRun(loaded.sourceId, read.rateLimited ? "rate_limited" : "succeeded", {
    remainingNodeIds: read.rateLimited?.remainingNodeIds ?? [],
  }, read.rateLimited?.retryAfter ?? null);

  return json(req, {
    applied,
    removed,
    retryAfter: read.rateLimited?.retryAfter ?? null,
    remainingNodeIds: read.rateLimited?.remainingNodeIds ?? [],
  });
}

async function loadSyncRows(req: Request, body: Body): Promise<{
  sourceId: string | null;
  components: StoredComponentSync[];
  tokens: StoredTokenSync[];
} | Response> {
  const componentIds = stringList(body.componentIds).slice(0, 200);
  const tokenIds = stringList(body.tokenIds).slice(0, 200);
  const sourceId = typeof body.sourceId === "string" ? body.sourceId : null;
  let componentQuery = adminClient().from("doc_components")
    .select("id, display_name, name, content, props, figma_snapshot, figma_node_id, figma_source_id");
  if (sourceId) componentQuery = componentQuery.eq("figma_source_id", sourceId);
  else if (componentIds.length > 0) componentQuery = componentQuery.in("id", componentIds);
  else componentQuery = componentQuery.limit(0);

  const componentResult = componentIds.length === 0 && !sourceId
    ? { data: [], error: null }
    : await componentQuery;
  if (componentResult.error) return fail(req, componentResult.error.message, 500);

  let tokenQuery = adminClient().from("design_tokens")
    .select("id, name, token_type, value, figma_snapshot, source_id");
  if (sourceId) tokenQuery = tokenQuery.eq("source_id", sourceId);
  else if (tokenIds.length > 0) tokenQuery = tokenQuery.in("id", tokenIds);
  const tokenResult = tokenIds.length === 0 && !sourceId
    ? { data: [], error: null }
    : await tokenQuery;
  if (tokenResult.error) return fail(req, tokenResult.error.message, 500);

  const components = ((componentResult.data ?? []) as Record<string, unknown>[])
    .filter(row => typeof row.figma_node_id === "string" && row.figma_node_id)
    .map(row => toStoredComponent(row));
  const tokens = ((tokenResult.data ?? []) as Record<string, unknown>[]).map(row => toStoredToken(row));
  const resolvedSource = sourceId
    ?? (components[0] ? String((componentResult.data as Record<string, unknown>[])[0]?.figma_source_id ?? "") : null)
    ?? (tokens[0] ? String((tokenResult.data as Record<string, unknown>[])[0]?.source_id ?? "") : null);
  return { sourceId: resolvedSource || null, components, tokens };
}

function toStoredComponent(row: Record<string, unknown>): StoredComponentSync {
  const snapshot = asSnapshot(row.figma_snapshot);
  const props = Array.isArray(row.props) ? row.props as StoredComponentSync["snapshot"]["variantProps"] : [];
  return {
    id: String(row.id),
    nodeId: String(row.figma_node_id),
    displayName: String(row.display_name ?? row.name ?? "Component"),
    content: (row.content && typeof row.content === "object") ? row.content as StoredComponentSync["content"] : {},
    snapshot: snapshot ?? {
      name: String(row.name ?? ""),
      description: "",
      variantProps: props,
      width: null,
      height: null,
      imageHash: null,
    },
  };
}

function toStoredToken(row: Record<string, unknown>): StoredTokenSync {
  const value = (row.value && typeof row.value === "object") ? row.value as StoredTokenSync["value"] : {};
  const snapshot = row.figma_snapshot && typeof row.figma_snapshot === "object"
    ? row.figma_snapshot as { description?: string; tokenType?: string }
    : null;
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    tokenType: String(row.token_type ?? ""),
    value,
    snapshot: {
      description: snapshot?.description ?? String(value.description ?? ""),
      tokenType: snapshot?.tokenType ?? String(row.token_type ?? ""),
    },
  };
}

function asSnapshot(value: unknown): StoredComponentSync["snapshot"] | null {
  if (!value || typeof value !== "object" || !("name" in value)) return null;
  const row = value as StoredComponentSync["snapshot"];
  return {
    name: row.name ?? "",
    description: row.description ?? "",
    variantProps: Array.isArray(row.variantProps) ? row.variantProps : [],
    width: row.width ?? null,
    height: row.height ?? null,
    imageHash: row.imageHash ?? null,
  };
}

async function fileKeyFor(sourceId: string | null): Promise<string | null> {
  if (!sourceId) return null;
  const { data } = await adminClient().from("figma_sources").select("file_key").eq("id", sourceId).maybeSingle();
  return typeof data?.file_key === "string" ? data.file_key : null;
}

async function fetchStyleIndex(
  fileKey: string,
  tokens: StoredTokenSync[],
  token: string,
): Promise<{ styles: LiveStyle[]; missingNodeIds: string[]; rateLimited: NodeReadRate | null }> {
  const specs = tokens.flatMap(row => {
    const nodeId = typeof row.value.figmaNodeId === "string" ? row.value.figmaNodeId : "";
    if (!nodeId) return [];
    return [{
      nodeId,
      description: typeof row.value.description === "string" ? row.value.description : row.snapshot.description,
      tokenType: row.tokenType,
    }];
  });
  const read = await fetchStyleNodeValues(fileKey, specs, token);
  const typeByNode = new Map(specs.map(spec => [spec.nodeId, spec.tokenType]));
  return {
    styles: read.values.map(value => ({
      nodeId: value.figmaNodeId,
      description: value.description,
      tokenType: typeByNode.get(value.figmaNodeId) ?? "color",
      value,
    })),
    missingNodeIds: read.missingNodeIds,
    rateLimited: read.rateLimited,
  };
}

async function replaceThumbnail(componentId: string, nodeId: string, remoteUrl: string, width: number | null, height: number | null): Promise<void> {
  const image = await fetch(remoteUrl);
  if (!image.ok) return;
  const bytes = new Uint8Array(await image.arrayBuffer());
  const path = `${componentId}/${nodeId.replace(/:/g, "-")}.png`;
  const upload = await adminClient().storage.from("figma-assets").upload(path, bytes, {
    contentType: "image/png",
    upsert: true,
  });
  if (upload.error) return;
  await adminClient().from("doc_component_assets").delete().eq("component_id", componentId).eq("figma_node_id", nodeId);
  await adminClient().from("doc_component_assets").insert({
    component_id: componentId,
    storage_path: path,
    kind: "thumbnail",
    width,
    height,
    figma_node_id: nodeId,
  });
}

async function recordSyncRun(
  sourceId: string | null,
  status: "succeeded" | "rate_limited",
  resume: { remainingNodeIds: string[] },
  retryAfter: string | null,
): Promise<void> {
  await adminClient().from("figma_import_runs").insert({
    source_id: sourceId,
    status,
    finished_at: new Date().toISOString(),
    retry_after: retryAfter,
    resume,
  });
}

// Deletes draft components, their bucket files, and draft tokens.
// Published rows are left in place. The figma_sources row is kept even when
// nothing remains, so a later import of the same file still reuses it.
async function discardDrafts(req: Request, body: Body): Promise<Response> {
  const requestedComponents = stringList(body.componentIds).slice(0, 200);
  const requestedTokens = stringList(body.tokenIds).slice(0, 200);
  const runIds = stringList(body.runIds).slice(0, 20);
  if (requestedComponents.length + requestedTokens.length + runIds.length === 0) {
    return fail(req, "Nothing selected");
  }

  const components: { id: string; status: string }[] = [];
  const tokens: { id: string; status: string }[] = [];

  if (runIds.length > 0) {
    const byRun = await loadByRuns(req, runIds);
    if (byRun instanceof Response) return byRun;
    components.push(...byRun.components);
    tokens.push(...byRun.tokens);
  }
  if (requestedComponents.length > 0) {
    const rows = await loadRows(req, "doc_components", requestedComponents);
    if (rows instanceof Response) return rows;
    components.push(...rows);
  }
  if (requestedTokens.length > 0) {
    const rows = await loadRows(req, "design_tokens", requestedTokens);
    if (rows instanceof Response) return rows;
    tokens.push(...rows);
  }

  const draftComponentIds = components.filter(row => row.status === "draft").map(row => row.id);
  const assets = draftComponentIds.length === 0
    ? []
    : await loadAssets(req, draftComponentIds);
  if (assets instanceof Response) return assets;

  const plan = planDiscard({ components, tokens, assets });
  if (plan.storagePaths.length > 0) {
    const removed = await adminClient().storage.from("figma-assets").remove(plan.storagePaths);
    if (removed.error) return fail(req, removed.error.message, 500);
  }
  if (plan.componentIds.length > 0) {
    const deleted = await adminClient()
      .from("doc_components")
      .delete()
      .in("id", plan.componentIds)
      .eq("status", "draft");
    if (deleted.error) return fail(req, deleted.error.message, 500);
  }
  if (plan.tokenIds.length > 0) {
    const deleted = await adminClient()
      .from("design_tokens")
      .delete()
      .in("id", plan.tokenIds)
      .eq("status", "draft");
    if (deleted.error) return fail(req, deleted.error.message, 500);
  }

  return json(req, {
    discardedComponents: plan.componentIds.length,
    discardedTokens: plan.tokenIds.length,
    removedFiles: plan.storagePaths.length,
    skippedPublished: plan.skippedPublishedIds.length,
  });
}

async function loadByRuns(req: Request, runIds: string[]): Promise<{ components: { id: string; status: string }[]; tokens: { id: string; status: string }[] } | Response> {
  const components = await adminClient().from("doc_components").select("id, status").in("import_run_id", runIds);
  if (components.error) return missingRunColumn(req, components.error);
  const tokens = await adminClient().from("design_tokens").select("id, status").in("import_run_id", runIds);
  if (tokens.error) return missingRunColumn(req, tokens.error);
  return {
    components: (components.data ?? []) as { id: string; status: string }[],
    tokens: (tokens.data ?? []) as { id: string; status: string }[],
  };
}

async function loadRows(req: Request, table: "doc_components" | "design_tokens", ids: string[]): Promise<{ id: string; status: string }[] | Response> {
  const { data, error } = await adminClient().from(table).select("id, status").in("id", ids);
  if (error) return fail(req, error.message, 500);
  return (data ?? []) as { id: string; status: string }[];
}

async function loadAssets(req: Request, componentIds: string[]): Promise<{ componentId: string; storagePath: string }[] | Response> {
  const { data, error } = await adminClient()
    .from("doc_component_assets")
    .select("component_id, storage_path")
    .in("component_id", componentIds);
  if (error) return fail(req, error.message, 500);
  return (data ?? []).map(row => ({
    componentId: String(row.component_id ?? ""),
    storagePath: String(row.storage_path ?? ""),
  }));
}

function missingRunColumn(req: Request, error: { code?: string; message?: string }): Response {
  const missing = error.code === "PGRST204" || error.code === "42703" || /import_run_id/i.test(error.message ?? "");
  return fail(
    req,
    missing
      ? "Apply the latest Supabase migration before discarding an import."
      : (error.message ?? "Could not load drafts"),
    missing ? 503 : 500,
  );
}

function rateLimitOf(error: unknown): { message: string; retryAfter: string | null } | null {
  if (error instanceof FigmaRequestError && error.status === 429) {
    return { message: error.message, retryAfter: error.retryAfter };
  }
  if (error instanceof ImportRequestError && error.status === 429) {
    return { message: error.message, retryAfter: error.retryAfter };
  }
  return null;
}

async function takenNames(
  req: Request,
  body: Body,
): Promise<{ displayNames: string[]; slugs: string[] } | Response> {
  const { data, error } = await adminClient()
    .from("doc_components")
    .select("display_name, slug");

  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /doc_components/i.test(error.message);
    if (missing) return fail(req, "Apply the Figma import migration before previewing names.", 503);
    return fail(req, error.message, 500);
  }

  const rows = (data ?? []) as Array<{ display_name?: string; slug?: string }>;
  return {
    displayNames: [
      ...rows.map(row => row.display_name ?? "").filter(Boolean),
      ...strings(body.reservedDisplayNames),
    ],
    slugs: [
      ...rows.map(row => row.slug ?? "").filter(Boolean),
      ...strings(body.reservedSlugs),
    ],
  };
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, RESERVED_CAP);
}

function stringList(value: unknown): string[] {
  return strings(value);
}

function styleList(value: unknown): { nodeId: string; name: string; description: string; tokenType: string }[] {
  if (!Array.isArray(value)) return [];
  const styles: { nodeId: string; name: string; description: string; tokenType: string }[] = [];
  for (const entry of value.slice(0, 200)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as StyleInput;
    if (typeof row.nodeId !== "string" || typeof row.name !== "string" || typeof row.tokenType !== "string") continue;
    styles.push({
      nodeId: row.nodeId,
      name: row.name,
      description: typeof row.description === "string" ? row.description : "",
      tokenType: row.tokenType,
    });
  }
  return styles;
}
