import type { DocState } from "./api";
import {
  addedPagePath,
  findAddedPageByPath,
  hydrateAddedPageSlugs,
  migrateStoredPageKey,
  normalizePagePath,
  pageAliases,
  type AddedPageRecord,
} from "./addedPageSlug";
import { placeholderEditKeys } from "./docEdits";
import { hiddenNavKey } from "./navDeletion";

export {
  contentKeyMatchesPage,
  migrateStoredPageKey,
  pageAliases,
  pageContentKeys,
  stablePageKey,
} from "./addedPageSlug";

function splitHiddenNavKey(key: string): { segmentId: string; path: string } | null {
  const index = key.indexOf(":");
  if (index <= 0) return null;
  const segmentId = key.slice(0, index);
  const path = key.slice(index + 1);
  if (!segmentId || !path) return null;
  return { segmentId, path };
}

function migrateHiddenNavKey(key: string, items: AddedPageRecord[]): string {
  const parsed = splitHiddenNavKey(key);
  if (!parsed) return key;
  const item = findAddedPageByPath(items, parsed.path)
    ?? items.find(entry => entry.id === parsed.path);
  if (!item) return key;
  const segmentId = item.sectionKey.split(":")[0] || parsed.segmentId;
  return hiddenNavKey(segmentId, addedPagePath(item));
}

function migrateHiddenTocId(id: string, items: AddedPageRecord[]): string {
  for (const item of items) {
    const current = placeholderEditKeys(addedPagePath(item));
    for (const alias of pageAliases(item)) {
      if (normalizePagePath(alias) === normalizePagePath(addedPagePath(item))) continue;
      const legacy = placeholderEditKeys(alias);
      if (id === legacy.body) return current.body;
      if (id === `${legacy.pageId}-accessibility`) return `${current.pageId}-accessibility`;
    }
  }
  return id;
}

function migrateEditKeys(
  edits: Record<string, string>,
  items: AddedPageRecord[],
): Record<string, string> {
  const next = { ...edits };
  for (const item of items) {
    const current = placeholderEditKeys(addedPagePath(item));
    for (const alias of pageAliases(item)) {
      if (normalizePagePath(alias) === normalizePagePath(addedPagePath(item))) continue;
      const legacy = placeholderEditKeys(alias);
      const pairs: Array<[string, string]> = [
        [legacy.title, current.title],
        [legacy.description, current.description],
        [legacy.bodyTitle, current.bodyTitle],
        [legacy.body, current.body],
        [`${legacy.pageId}-ai-accessibility`, `${current.pageId}-ai-accessibility`],
      ];
      for (const [from, to] of pairs) {
        if (next[from] === undefined) continue;
        if (next[to] === undefined) next[to] = next[from];
        delete next[from];
      }
    }
  }
  return next;
}

function migrateBlocks<T extends { pageId: string }>(blocks: T[], items: AddedPageRecord[]): T[] {
  return blocks.map(block => {
    const pageId = migrateStoredPageKey(block.pageId, items);
    return pageId === block.pageId ? block : { ...block, pageId };
  });
}

/** Idempotent rewrite of path-keyed CMS fields onto added-page ids or current slugs. */
export function migrateDocStatePageKeys(state: DocState): DocState {
  const items = hydrateAddedPageSlugs(state.addedNav, state.edits);
  return {
    ...state,
    addedNav: items,
    edits: migrateEditKeys(state.edits, items),
    hiddenToc: [...new Set(state.hiddenToc.map(id => migrateHiddenTocId(id, items)))],
    hiddenNav: [...new Set(state.hiddenNav.map(key => migrateHiddenNavKey(key, items)))],
    figmaBlocks: migrateBlocks(state.figmaBlocks, items),
    storybookBlocks: migrateBlocks(state.storybookBlocks ?? [], items),
  };
}

export function hiddenTocIdsForPage(
  hiddenToc: Iterable<string>,
  pathname: string,
  items: AddedPageRecord[],
): Set<string> {
  const hidden = new Set(hiddenToc);
  const item = findAddedPageByPath(items, pathname) ?? items.find(entry => entry.id === pathname);
  if (!item) return hidden;

  const current = placeholderEditKeys(addedPagePath(item));
  for (const alias of pageAliases(item)) {
    const legacy = placeholderEditKeys(alias);
    if (hidden.has(legacy.body)) hidden.add(current.body);
    if (hidden.has(`${legacy.pageId}-accessibility`)) hidden.add(`${current.pageId}-accessibility`);
  }
  return hidden;
}
