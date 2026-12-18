// Save a plugin JSON export with the signed-in editor's Supabase client.
// RLS already lets editors insert figma_sources, doc_components, design_tokens,
// and figma_import_runs. This path does not call an Edge Function or Figma.

import type { FigmaImportReport } from "../api.ts";
import { isSupabaseConfigured, supabase } from "../supabase.ts";
import { notifyDraftsChanged } from "./draftsChanged.ts";
import { tokenIdentity } from "./importPlan.ts";
import {
  planPluginImport,
  sourceUrlForFileKey,
  type PluginExportV1,
  type PluginImportPlan,
} from "./pluginExport.ts";

export interface PluginImportRequest {
  exported: PluginExportV1;
  componentNodeIds: string[];
  styleNodeIds: string[];
  reserved: { displayNames: string[]; slugs: string[] };
  canEdit: boolean;
}

interface ImportFacts {
  sourceId: string | null;
  taken: { displayNames: string[]; slugs: string[] };
  existingNodeIds: string[];
  existingTokenKeys: string[];
}

export async function previewPluginImport(input: PluginImportRequest): Promise<PluginImportPlan> {
  await assertEditor(input.canEdit);
  const facts = await loadFacts(input, false);
  return planPluginImport(input.exported, input, facts);
}

export async function commitPluginImport(input: PluginImportRequest): Promise<FigmaImportReport> {
  await assertEditor(input.canEdit);
  const facts = await loadFacts(input, true);
  const plan = planPluginImport(input.exported, input, facts);
  return writePlan(plan, facts.sourceId);
}

async function assertEditor(canEdit: boolean) {
  if (!canEdit) throw new Error("Only an editor or admin can import from Figma.");
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  if (!data.session) throw new Error("Sign in as an editor or admin to import.");
}

async function loadFacts(input: PluginImportRequest, createSource: boolean): Promise<ImportFacts> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const fileKey = input.exported.fileKey;
  const sourceUrl = sourceUrlForFileKey(fileKey);
  const sourceId = fileKey && sourceUrl
    ? createSource
      ? await ensureSource(fileKey, input.exported.fileName.trim() || "Figma file", sourceUrl)
      : await findSource(fileKey)
    : null;
  // A pasted Figma URL can store the same file under a node id. Treat every
  // source for this file as already imported so a JSON export does not copy them.
  const relatedSourceIds = fileKey ? await sourceIdsForFile(fileKey) : [];

  const names = await supabase.from("doc_components").select("display_name, slug").limit(5000);
  if (names.error) throw explain(names.error);
  const nodeIds = await componentNodeIds(relatedSourceIds);
  const tokenKeys = await tokenKeysFor(relatedSourceIds);
  return {
    sourceId,
    taken: {
      displayNames: [
        ...(names.data ?? []).map(row => String(row.display_name ?? "")).filter(Boolean),
        ...input.reserved.displayNames,
      ],
      slugs: [
        ...(names.data ?? []).map(row => String(row.slug ?? "")).filter(Boolean),
        ...input.reserved.slugs,
      ],
    },
    existingNodeIds: nodeIds,
    existingTokenKeys: tokenKeys,
  };
}

async function sourceIdsForFile(fileKey: string): Promise<string[]> {
  if (!supabase) return [];
  const found = await supabase.from("figma_sources").select("id").eq("file_key", fileKey).limit(100);
  if (found.error) throw explain(found.error);
  return (found.data ?? []).map(row => String(row.id)).filter(Boolean);
}

async function findSource(fileKey: string): Promise<string | null> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const found = await supabase
    .from("figma_sources")
    .select("id")
    .eq("file_key", fileKey)
    .is("node_id", null)
    .maybeSingle();
  if (found.error) throw explain(found.error);
  return typeof found.data?.id === "string" ? found.data.id : null;
}

async function ensureSource(fileKey: string, fileName: string, url: string): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const existing = await findSource(fileKey);
  const now = new Date().toISOString();
  if (existing) {
    const updated = await supabase.from("figma_sources").update({
      url,
      name: fileName,
      last_synced_at: now,
    }).eq("id", existing);
    if (updated.error) throw explain(updated.error);
    return existing;
  }
  const inserted = await supabase.from("figma_sources").insert({
    file_key: fileKey,
    node_id: null,
    url,
    name: fileName,
    last_synced_at: now,
  }).select("id").single();
  if (inserted.error || !inserted.data) throw explain(inserted.error ?? { message: "Could not save the Figma source" });
  return inserted.data.id as string;
}

async function componentNodeIds(sourceIds: string[]): Promise<string[]> {
  if (!supabase || sourceIds.length === 0) return [];
  const { data, error } = await supabase
    .from("doc_components")
    .select("figma_node_id")
    .in("figma_source_id", sourceIds)
    .limit(5000);
  if (error) throw explain(error);
  return (data ?? []).map(row => String(row.figma_node_id ?? "")).filter(Boolean);
}

async function tokenKeysFor(sourceIds: string[]): Promise<string[]> {
  if (!supabase || sourceIds.length === 0) return [];
  const { data, error } = await supabase
    .from("design_tokens")
    .select("collection, name")
    .in("source_id", sourceIds)
    .limit(5000);
  if (error) throw explain(error);
  return (data ?? []).map(row => tokenIdentity({
    collection: String(row.collection ?? ""),
    name: String(row.name ?? ""),
  }));
}

async function writePlan(plan: PluginImportPlan, sourceId: string | null): Promise<FigmaImportReport> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const started = await supabase.from("figma_import_runs").insert({
    source_id: sourceId,
    status: "running",
  }).select("id").single();
  if (started.error || !started.data) throw explain(started.error ?? { message: "Could not start the import run" });
  const runId = started.data.id as string;

  const report: FigmaImportReport = {
    runId,
    status: "succeeded",
    retryAfter: null,
    remainingNodeIds: [],
    created: [],
    renamed: [],
    skipped: plan.skipped.map(item => ({ nodeId: item.nodeId, name: item.name, reason: item.reason })),
    failed: [],
    tokensCreated: 0,
    tokensSkipped: plan.skipped.filter(item => item.kind === "token").length,
    imagesStored: 0,
  };

  try {
    const checkedAt = new Date().toISOString();
    for (const component of plan.components) {
      const { error } = await supabase.from("doc_components").insert({
        ...component.row,
        figma_source_id: sourceId,
        import_run_id: runId,
        last_checked_at: checkedAt,
      });
      if (error) {
        report.failed.push({ nodeId: component.nodeId, name: component.name, error: error.message });
        continue;
      }
      const saved = {
        nodeId: component.nodeId,
        name: component.name,
        displayName: component.displayName,
        slug: component.slug,
      };
      report.created.push(saved);
      if (component.renamed) report.renamed.push(saved);
    }

    for (const token of plan.tokens) {
      const { error } = await supabase.from("design_tokens").insert({
        ...token.row,
        source_id: sourceId,
        import_run_id: runId,
        last_checked_at: checkedAt,
      });
      if (error) {
        report.failed.push({ nodeId: token.nodeId, name: token.summaryName, error: error.message });
        continue;
      }
      report.tokensCreated += 1;
    }

    report.status = report.failed.length > 0 && report.created.length === 0 && report.tokensCreated === 0
      ? "failed"
      : "succeeded";
    await finishRun(runId, report, report.status === "failed" ? "Nothing was saved." : null);
    if (report.created.length > 0 || report.tokensCreated > 0) notifyDraftsChanged();
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed";
    report.status = "failed";
    try {
      await finishRun(runId, report, message);
    } catch {
      // The original failure is the one to show.
    }
    throw error instanceof Error ? error : new Error(message);
  }
}

async function finishRun(runId: string, report: FigmaImportReport, error: string | null) {
  if (!supabase) return;
  const { error: updateError } = await supabase.from("figma_import_runs").update({
    status: report.status === "succeeded" ? "succeeded" : "failed",
    finished_at: new Date().toISOString(),
    component_count: report.created.length,
    asset_count: 0,
    token_count: report.tokensCreated,
    error,
    retry_after: null,
    resume: { remainingNodeIds: [] },
  }).eq("id", runId);
  if (updateError) throw explain(updateError);
}

function explain(error: { code?: string; message?: string }): Error {
  const message = error.message ?? "Could not save the import";
  if (error.code === "PGRST205" || error.code === "42P01") {
    return new Error("Apply the Figma import migration before importing JSON.");
  }
  if (error.code === "42501" || /row-level security/i.test(message)) {
    return new Error("Only an editor or admin can import from Figma.");
  }
  return new Error(message);
}
