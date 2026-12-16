// Decide which drafts to delete, and which storage files go with them.
// An identical copy lives at supabase/functions/_shared/discardPlan.ts.
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// Published rows are never included. figma_sources rows are not deleted.

export interface DiscardCandidate {
  id: string;
  status: string;
}

export interface DiscardAsset {
  componentId: string;
  storagePath: string;
}

export interface DiscardPlan {
  componentIds: string[];
  tokenIds: string[];
  storagePaths: string[];
  skippedPublishedIds: string[];
}

export function planDiscard(input: {
  components?: DiscardCandidate[];
  tokens?: DiscardCandidate[];
  assets?: DiscardAsset[];
}): DiscardPlan {
  const componentIds = draftIds(input.components);
  const tokenIds = draftIds(input.tokens);
  const draftComponents = new Set(componentIds);
  const storagePaths: string[] = [];
  const seenPaths = new Set<string>();
  for (const asset of input.assets ?? []) {
    const path = asset.storagePath.trim();
    if (!path || !draftComponents.has(asset.componentId) || seenPaths.has(path)) continue;
    seenPaths.add(path);
    storagePaths.push(path);
  }
  return {
    componentIds,
    tokenIds,
    storagePaths,
    skippedPublishedIds: [
      ...publishedIds(input.components),
      ...publishedIds(input.tokens),
    ],
  };
}

function draftIds(rows: DiscardCandidate[] | undefined): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    if (row.status !== "draft" || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
  }
  return ids;
}

function publishedIds(rows: DiscardCandidate[] | undefined): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    if (row.status === "draft" || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
  }
  return ids;
}
