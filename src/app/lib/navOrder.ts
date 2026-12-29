import type { NavItem, NavSection } from "../components/nav-data";
import type { AddedNavRef } from "./navTrail";
import { addedPagePath } from "./addedPageSlug";

/** Stored in `doc_state.edits` so sidebar order persists without a schema change. */
export const NAV_ORDER_KEY = "nav-order";

export type NavMoveDirection = "up" | "down";

export interface NavOrder {
  /** segmentId → group titles in display order */
  groups: Record<string, string[]>;
  /** `${segmentId}:${groupTitle}` → page refs in display order */
  pages: Record<string, string[]>;
}

export type SidebarPage =
  | { kind: "builtin"; ref: string; item: NavItem }
  | { kind: "draft"; ref: string; id: string; sectionKey: string; path: string };

export interface SidebarSection {
  title: string;
  pages: SidebarPage[];
}

const EMPTY_ORDER: NavOrder = { groups: {}, pages: {} };

export function emptyNavOrder(): NavOrder {
  return { groups: {}, pages: {} };
}

export function builtinPageRef(path: string): string {
  return path;
}

export function draftPageRef(id: string): string {
  return `draft:${id}`;
}

export function sectionOrderKey(segmentId: string, title: string): string {
  return `${segmentId}:${title}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    items.push(trimmed);
  }
  return items;
}

function stringListMap(value: unknown): Record<string, string[]> {
  if (!isRecord(value)) return {};
  const next: Record<string, string[]> = {};
  for (const [key, list] of Object.entries(value)) {
    const trimmed = key.trim();
    if (!trimmed) continue;
    const items = stringList(list);
    if (items.length) next[trimmed] = items;
  }
  return next;
}

export function parseNavOrder(raw: string | undefined): NavOrder {
  if (!raw?.trim()) return emptyNavOrder();
  try {
    const value = JSON.parse(raw) as unknown;
    if (!isRecord(value)) return emptyNavOrder();
    return {
      groups: stringListMap(value.groups),
      pages: stringListMap(value.pages),
    };
  } catch {
    return emptyNavOrder();
  }
}

export function serializeNavOrder(order: NavOrder): string {
  return JSON.stringify({
    groups: stringListMap(order.groups),
    pages: stringListMap(order.pages),
  });
}

export function navOrderFromEdits(edits: Record<string, string> | undefined): NavOrder {
  return parseNavOrder(edits?.[NAV_ORDER_KEY]);
}

/** Keep saved ids first, then append anything new in its current relative order. */
export function applySavedOrder<T>(items: T[], saved: string[] | undefined, key: (item: T) => string): T[] {
  if (!saved?.length) return items;
  const remaining = new Map(items.map(item => [key(item), item]));
  const ordered: T[] = [];
  for (const id of saved) {
    const item = remaining.get(id);
    if (!item) continue;
    ordered.push(item);
    remaining.delete(id);
  }
  for (const item of items) {
    if (remaining.has(key(item))) ordered.push(item);
  }
  return ordered;
}

export function applyGroupOrder(nav: NavSection[], segmentId: string, order: NavOrder): NavSection[] {
  return applySavedOrder(nav, order.groups[segmentId], section => section.title);
}

export function sectionPages(
  segmentId: string,
  section: NavSection,
  addedNavItems: AddedNavRef[],
): SidebarPage[] {
  const sectionKey = sectionOrderKey(segmentId, section.title);
  const pages: SidebarPage[] = section.items.map(item => ({
    kind: "builtin" as const,
    ref: builtinPageRef(item.path),
    item,
  }));
  for (const added of addedNavItems) {
    if (added.sectionKey !== sectionKey) continue;
    pages.push({
      kind: "draft",
      ref: draftPageRef(added.id),
      id: added.id,
      sectionKey: added.sectionKey,
      path: addedPagePath(added),
    });
  }
  return pages;
}

export function orderedSectionPages(
  segmentId: string,
  section: NavSection,
  addedNavItems: AddedNavRef[],
  order: NavOrder,
): SidebarPage[] {
  return applySavedOrder(
    sectionPages(segmentId, section, addedNavItems),
    order.pages[sectionOrderKey(segmentId, section.title)],
    page => page.ref,
  );
}

export function buildSidebarTree(input: {
  nav: NavSection[];
  segmentId: string;
  addedNavItems: AddedNavRef[];
  order: NavOrder;
}): SidebarSection[] {
  return applyGroupOrder(input.nav, input.segmentId, input.order).map(section => ({
    title: section.title,
    pages: orderedSectionPages(input.segmentId, section, input.addedNavItems, input.order),
  }));
}

export function visibleSidebarPages(
  pages: SidebarPage[],
  isHidden: (page: SidebarPage) => boolean,
): SidebarPage[] {
  return pages.filter(page => !isHidden(page));
}

function cloneOrder(order: NavOrder): NavOrder {
  return {
    groups: Object.fromEntries(Object.entries(order.groups).map(([key, list]) => [key, [...list]])),
    pages: Object.fromEntries(Object.entries(order.pages).map(([key, list]) => [key, [...list]])),
  };
}

export function moveId(ids: string[], id: string, direction: NavMoveDirection): string[] {
  const index = ids.indexOf(id);
  if (index < 0) return ids;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  const [removed] = next.splice(index, 1);
  next.splice(target, 0, removed);
  return next;
}

/** Swap with the next visible neighbor so a hidden page keeps its slot. */
export function moveVisibleId(
  ids: string[],
  id: string,
  direction: NavMoveDirection,
  isHidden: (id: string) => boolean,
): string[] {
  const visible = ids.filter(entry => !isHidden(entry));
  const moved = moveId(visible, id, direction);
  if (moved === visible) return ids;
  const queue = [...moved];
  return ids.map(entry => (isHidden(entry) ? entry : queue.shift() ?? entry));
}

export function reorderIds(ids: string[], fromId: string, toId: string): string[] {
  if (fromId === toId) return ids;
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0) return ids;
  const next = [...ids];
  const [removed] = next.splice(from, 1);
  next.splice(to, 0, removed);
  return next;
}

export function setGroupOrder(order: NavOrder, segmentId: string, titles: string[]): NavOrder {
  const next = cloneOrder(order);
  next.groups[segmentId] = stringList(titles);
  return next;
}

export function setPageOrder(order: NavOrder, segmentId: string, title: string, refs: string[]): NavOrder {
  const next = cloneOrder(order);
  next.pages[sectionOrderKey(segmentId, title)] = stringList(refs);
  return next;
}

export function moveNavGroup(
  order: NavOrder,
  segmentId: string,
  currentTitles: string[],
  title: string,
  direction: NavMoveDirection,
): NavOrder {
  return setGroupOrder(order, segmentId, moveId(currentTitles, title, direction));
}

export function moveNavPage(
  order: NavOrder,
  segmentId: string,
  title: string,
  currentRefs: string[],
  ref: string,
  direction: NavMoveDirection,
  hiddenRefs: Iterable<string> = [],
): NavOrder {
  const hidden = new Set(hiddenRefs);
  return setPageOrder(
    order,
    segmentId,
    title,
    moveVisibleId(currentRefs, ref, direction, entry => hidden.has(entry)),
  );
}

export function reorderNavGroup(
  order: NavOrder,
  segmentId: string,
  currentTitles: string[],
  fromTitle: string,
  toTitle: string,
): NavOrder {
  return setGroupOrder(order, segmentId, reorderIds(currentTitles, fromTitle, toTitle));
}

export function reorderNavPage(
  order: NavOrder,
  segmentId: string,
  title: string,
  currentRefs: string[],
  fromRef: string,
  toRef: string,
): NavOrder {
  return setPageOrder(order, segmentId, title, reorderIds(currentRefs, fromRef, toRef));
}

export function pagePath(page: SidebarPage): string {
  return page.kind === "builtin" ? page.item.path : page.path;
}

export { EMPTY_ORDER };
