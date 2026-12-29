import type { NavSection } from "../components/nav-data";
import type { AddedNavRef } from "./navTrail";
import { hiddenNavKey } from "./navDeletion";

/** Stored in `doc_state.edits` so added groups persist without a schema change. */
export const ADDED_NAV_GROUPS_KEY = "nav-added-groups";
export const DEFAULT_ADDED_GROUP_TITLE = "Pages";

export interface AddedNavGroup {
  segmentId: string;
  title: string;
}

export function normalizeGroupTitle(title: string): string {
  return title.replace(/:/g, " ").replace(/\s+/g, " ").trim();
}

export function parseAddedNavGroups(raw: string | undefined): AddedNavGroup[] {
  if (!raw?.trim()) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    const groups: AddedNavGroup[] = [];
    const seen = new Set<string>();
    for (const entry of value) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as Record<string, unknown>;
      const segmentId = typeof record.segmentId === "string" ? record.segmentId.trim() : "";
      const title = typeof record.title === "string" ? normalizeGroupTitle(record.title) : "";
      if (!segmentId || !title) continue;
      const key = `${segmentId}:${title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      groups.push({ segmentId, title });
    }
    return groups;
  } catch {
    return [];
  }
}

export function serializeAddedNavGroups(groups: AddedNavGroup[]): string {
  return JSON.stringify(
    groups.map(group => ({
      segmentId: group.segmentId,
      title: normalizeGroupTitle(group.title),
    })).filter(group => group.segmentId && group.title),
  );
}

export function addedNavGroupsFromEdits(edits: Record<string, string> | undefined): AddedNavGroup[] {
  return parseAddedNavGroups(edits?.[ADDED_NAV_GROUPS_KEY]);
}

export function uniqueGroupTitle(base: string, existingTitles: string[]): string {
  const normalized = normalizeGroupTitle(base) || DEFAULT_ADDED_GROUP_TITLE;
  const taken = new Set(existingTitles.map(title => title.toLowerCase()));
  if (!taken.has(normalized.toLowerCase())) return normalized;
  let n = 2;
  while (taken.has(`${normalized} ${n}`.toLowerCase())) n += 1;
  return `${normalized} ${n}`;
}

export function resolveSegmentNav(
  nav: NavSection[],
  segmentId: string,
  groups: AddedNavGroup[],
  order: { groups: Record<string, string[]> },
): NavSection[] {
  const merged = mergeNavWithAddedGroups(nav, segmentId, groups);
  const saved = order.groups[segmentId];
  if (!saved?.length) return merged;
  const remaining = new Map(merged.map(section => [section.title, section]));
  const ordered: NavSection[] = [];
  for (const title of saved) {
    const section = remaining.get(title);
    if (!section) continue;
    ordered.push(section);
    remaining.delete(title);
  }
  for (const section of merged) {
    if (remaining.has(section.title)) ordered.push(section);
  }
  return ordered;
}

export function mergeNavWithAddedGroups(
  nav: NavSection[],
  segmentId: string,
  groups: AddedNavGroup[],
): NavSection[] {
  const merged = nav.map(section => ({ ...section, items: [...section.items] }));
  const titles = new Set(merged.map(section => section.title));
  for (const group of groups) {
    if (group.segmentId !== segmentId) continue;
    if (titles.has(group.title)) continue;
    titles.add(group.title);
    merged.push({ title: group.title, items: [] });
  }
  return merged;
}

export function visibleNavPageCount(input: {
  segmentId: string;
  nav: NavSection[];
  hiddenNavItems: Iterable<string>;
  addedNavItems: AddedNavRef[];
}): number {
  const hidden = new Set(input.hiddenNavItems);
  let count = 0;
  for (const section of input.nav) {
    for (const item of section.items) {
      if (!hidden.has(hiddenNavKey(input.segmentId, item.path))) count += 1;
    }
    const sectionKey = `${input.segmentId}:${section.title}`;
    count += input.addedNavItems.filter(item => item.sectionKey === sectionKey).length;
  }
  // Drafts whose group is missing from nav still count so a leftover page is not treated as empty.
  for (const item of input.addedNavItems) {
    if (!item.sectionKey.startsWith(`${input.segmentId}:`)) continue;
    const title = item.sectionKey.slice(input.segmentId.length + 1);
    if (!input.nav.some(section => section.title === title)) count += 1;
  }
  return count;
}

export function sectionHasVisiblePages(input: {
  segmentId: string;
  nav: NavSection[];
  hiddenNavItems: Iterable<string>;
  addedNavItems: AddedNavRef[];
}): boolean {
  return visibleNavPageCount(input) > 0;
}

export function planAddPage(input: {
  segmentId: string;
  nav: NavSection[];
  groups: AddedNavGroup[];
  preferredTitle?: string;
}): { groups: AddedNavGroup[]; sectionTitle: string; createdGroup: boolean } {
  const merged = mergeNavWithAddedGroups(input.nav, input.segmentId, input.groups);
  if (input.preferredTitle && merged.some(section => section.title === input.preferredTitle)) {
    return { groups: input.groups, sectionTitle: input.preferredTitle, createdGroup: false };
  }
  if (merged[0]) {
    return { groups: input.groups, sectionTitle: merged[0].title, createdGroup: false };
  }
  const title = uniqueGroupTitle(DEFAULT_ADDED_GROUP_TITLE, []);
  return {
    groups: [...input.groups, { segmentId: input.segmentId, title }],
    sectionTitle: title,
    createdGroup: true,
  };
}

export function removeAddedNavGroup(
  groups: AddedNavGroup[],
  segmentId: string,
  title: string,
): AddedNavGroup[] {
  return groups.filter(group => !(group.segmentId === segmentId && group.title === title));
}

export function pruneEmptyAddedGroups(
  groups: AddedNavGroup[],
  addedNavItems: AddedNavRef[],
): AddedNavGroup[] {
  return groups.filter(group =>
    addedNavItems.some(item => item.sectionKey === `${group.segmentId}:${group.title}`),
  );
}

export function planAddGroup(input: {
  segmentId: string;
  nav: NavSection[];
  groups: AddedNavGroup[];
  title?: string;
}): { groups: AddedNavGroup[]; sectionTitle: string } {
  const merged = mergeNavWithAddedGroups(input.nav, input.segmentId, input.groups);
  const sectionTitle = uniqueGroupTitle(
    input.title ?? "New group",
    merged.map(section => section.title),
  );
  return {
    groups: [...input.groups, { segmentId: input.segmentId, title: sectionTitle }],
    sectionTitle,
  };
}
