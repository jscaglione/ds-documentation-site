import type { NavSection } from "../components/nav-data";
import { DESIGN_SYSTEMS, matchDesignSystem } from "../../design-systems/catalog";
import type { DesignSystem } from "../../design-systems/createDesignSystem";
import type { AddedNavRef } from "./navTrail";
import { isSidebarDraftPath } from "./navTrail";
import { buildSidebarTree, emptyNavOrder, pagePath, type NavOrder } from "./navOrder";
import {
  addedPageIdFromPath,
  addedPagePath,
  findAddedPageByPath,
  redirectForAddedPagePath,
} from "./addedPageSlug";
import { mergeNavWithAddedGroups, type AddedNavGroup } from "./addedNavGroups";

/** Production is copied under this folder; React Router may or may not strip it. */
export const APP_BASE_PATH = "/ds-documentation-site";

export interface NavReplaceRedirect {
  to: string;
  replace: true;
}

export interface VisibleNavPage {
  path: string;
  sectionTitle: string;
  kind: "builtin" | "draft";
  draftId?: string;
}

export interface NavDeletionState {
  hiddenNavItems: Iterable<string>;
  addedNavItems: AddedNavRef[];
  addedNavGroups?: AddedNavGroup[];
  navOrder?: NavOrder;
  segments?: DesignSystem[];
  /** Used for drafts, whose design system is not in the URL. */
  activeSegmentId?: string;
}

function hiddenSet(hiddenNavItems: Iterable<string>): Set<string> {
  return new Set(hiddenNavItems);
}

function segmentsOf(state: NavDeletionState): DesignSystem[] {
  return state.segments ?? DESIGN_SYSTEMS;
}

/**
 * Strip query, hash, trailing slashes, and the production folder prefix so
 * `/components/button/`, `/ds-documentation-site/components/button`, and
 * `/components/button` all name the same page.
 */
export function normalizeNavPath(pathname: string): string {
  let path = (pathname.split(/[?#]/)[0] || "/").trim() || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  if (path === APP_BASE_PATH || path.startsWith(`${APP_BASE_PATH}/`)) {
    path = path.slice(APP_BASE_PATH.length) || "/";
  }
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}

export function hiddenNavKey(segmentId: string, path: string): string {
  return `${segmentId}:${normalizeNavPath(path)}`;
}

export function draftPath(id: string): string {
  return `/drafts/${id}`;
}

export function draftIdFromPath(pathname: string, addedNavItems: AddedNavRef[] = []): string | null {
  const path = normalizeNavPath(pathname);
  const fromAdded = addedPageIdFromPath(path, addedNavItems);
  if (fromAdded) return fromAdded;
  if (!path.startsWith("/drafts/")) return null;
  const id = path.slice("/drafts/".length);
  if (!id || id.includes("/")) return null;
  return id;
}

function splitSectionKey(sectionKey: string): { segmentId: string; title: string } | null {
  const index = sectionKey.indexOf(":");
  if (index <= 0) return null;
  const segmentId = sectionKey.slice(0, index);
  const title = sectionKey.slice(index + 1);
  if (!segmentId || !title) return null;
  return { segmentId, title };
}

function pathsMatch(itemPath: string, pathname: string): boolean {
  return normalizeNavPath(itemPath) === normalizeNavPath(pathname);
}

function findSegment(segments: DesignSystem[], id: string | undefined): DesignSystem | undefined {
  if (!id) return undefined;
  return segments.find(segment => segment.id === id);
}

function ownerOfBuiltinPath(pathname: string, segments: DesignSystem[]): DesignSystem | undefined {
  const path = normalizeNavPath(pathname);
  for (const segment of segments) {
    for (const section of segment.nav) {
      if (section.items.some(item => pathsMatch(item.path, path))) return segment;
    }
  }
  return undefined;
}

function builtinLocation(
  pathname: string,
  segments: DesignSystem[],
): { segment: DesignSystem; section: NavSection; path: string } | null {
  const path = normalizeNavPath(pathname);
  for (const segment of segments) {
    for (const section of segment.nav) {
      const item = section.items.find(entry => pathsMatch(entry.path, path));
      if (item) return { segment, section, path: item.path };
    }
  }
  return null;
}

function navExtras(state?: Pick<NavDeletionState, "addedNavGroups" | "navOrder">) {
  return {
    addedNavGroups: state?.addedNavGroups,
    navOrder: state?.navOrder,
  };
}

/** Sidebar order: saved group and page order when present, otherwise built-ins then drafts. */
export function visibleNavPages(
  segment: DesignSystem,
  hiddenNavItems: Iterable<string>,
  addedNavItems: AddedNavRef[],
  extras: { addedNavGroups?: AddedNavGroup[]; navOrder?: NavOrder } = {},
): VisibleNavPage[] {
  const hidden = hiddenSet(hiddenNavItems);
  const nav = mergeNavWithAddedGroups(segment.nav, segment.id, extras.addedNavGroups ?? []);
  const tree = buildSidebarTree({
    nav,
    segmentId: segment.id,
    addedNavItems,
    order: extras.navOrder ?? emptyNavOrder(),
  });
  const pages: VisibleNavPage[] = [];
  for (const section of tree) {
    for (const page of section.pages) {
      if (page.kind === "builtin" && hidden.has(hiddenNavKey(segment.id, page.item.path))) continue;
      pages.push({
        path: pagePath(page),
        sectionTitle: section.title,
        kind: page.kind,
        draftId: page.kind === "draft" ? page.id : undefined,
      });
    }
  }
  return pages;
}

function firstSurvivingPath(pages: VisibleNavPage[], overviewPath: string): string {
  if (pages.some(page => pathsMatch(page.path, overviewPath))) return overviewPath;
  if (pages[0]) return pages[0].path;
  if (overviewPath && overviewPath !== "/") return "/";
  return "/";
}

function safeTarget(to: string, from: string, state: NavDeletionState): string {
  if (!pathsMatch(to, from) && !isUnavailableNavPath(to, state)) return to;
  if (!pathsMatch("/", from) && !isUnavailableNavPath("/", state)) return "/";
  return to;
}

/**
 * Next surviving page in the same section, then previous in that section,
 * then the first surviving page in the design system, then overview / `/`.
 */
export function survivingPathAfterRemoval(input: {
  removedPath: string;
  sectionTitle: string;
  segment: DesignSystem;
  hiddenNavItems: Iterable<string>;
  addedNavItems: AddedNavRef[];
  addedNavGroups?: AddedNavGroup[];
  navOrder?: NavOrder;
  /** Draft list used to recover the removed page's place in the section. */
  orderAddedNavItems?: AddedNavRef[];
}): string {
  const extras = { addedNavGroups: input.addedNavGroups, navOrder: input.navOrder };
  const remaining = visibleNavPages(input.segment, input.hiddenNavItems, input.addedNavItems, extras);
  const sectionPages = remaining.filter(page => page.sectionTitle === input.sectionTitle);

  const originalOrder = originalSectionPaths(
    input.segment,
    input.sectionTitle,
    input.orderAddedNavItems ?? input.addedNavItems,
    input.removedPath,
    extras,
  );
  const removedIndex = originalOrder.findIndex(path => pathsMatch(path, input.removedPath));

  if (removedIndex >= 0) {
    for (let i = removedIndex + 1; i < originalOrder.length; i++) {
      const candidate = originalOrder[i];
      if (sectionPages.some(page => pathsMatch(page.path, candidate))) return candidate;
    }
    for (let i = removedIndex - 1; i >= 0; i--) {
      const candidate = originalOrder[i];
      if (sectionPages.some(page => pathsMatch(page.path, candidate))) return candidate;
    }
  } else if (sectionPages[0]) {
    return sectionPages[0].path;
  }

  return firstSurvivingPath(remaining, input.segment.defaultPath || "/");
}

function originalSectionPaths(
  segment: DesignSystem,
  sectionTitle: string,
  addedNavItems: AddedNavRef[],
  removedPath: string,
  extras: { addedNavGroups?: AddedNavGroup[]; navOrder?: NavOrder } = {},
): string[] {
  const nav = mergeNavWithAddedGroups(segment.nav, segment.id, extras.addedNavGroups ?? []);
  const tree = buildSidebarTree({
    nav,
    segmentId: segment.id,
    addedNavItems,
    order: extras.navOrder ?? emptyNavOrder(),
  });
  const section = tree.find(entry => entry.title === sectionTitle);
  const paths = (section?.pages ?? []).map(pagePath);
  if (!paths.some(path => pathsMatch(path, removedPath))) paths.push(normalizeNavPath(removedPath));
  return paths;
}

function replaceTo(path: string): NavReplaceRedirect {
  return { to: path, replace: true };
}

function currentIs(pathname: string, target: string): boolean {
  return pathsMatch(pathname, target);
}

/** Plan the redirect after hiding a built-in sidebar item. Null if the open page is unchanged. */
export function planAfterHidingNavItem(
  pathname: string,
  segmentId: string,
  itemPath: string,
  state: NavDeletionState,
): NavReplaceRedirect | null {
  if (!currentIs(pathname, itemPath)) return null;
  const segments = segmentsOf(state);
  const segment = findSegment(segments, segmentId) ?? ownerOfBuiltinPath(itemPath, segments);
  if (!segment) return replaceTo("/");
  const located = builtinLocation(itemPath, segments);
  const hidden = hiddenSet(state.hiddenNavItems);
  hidden.add(hiddenNavKey(segment.id, itemPath));
  const to = survivingPathAfterRemoval({
    removedPath: itemPath,
    sectionTitle: located?.section.title ?? "",
    segment,
    hiddenNavItems: hidden,
    addedNavItems: state.addedNavItems,
    addedNavGroups: state.addedNavGroups,
    navOrder: state.navOrder,
  });
  return replaceTo(safeTarget(to, pathname, { ...state, hiddenNavItems: hidden }));
}

/** Plan the redirect after removing an added/draft page. Null if the open page is unchanged. */
export function planAfterRemovingDraft(
  pathname: string,
  draftId: string,
  state: NavDeletionState,
): NavReplaceRedirect | null {
  const removed = state.addedNavItems.find(item => item.id === draftId);
  const removedPath = removed ? addedPagePath(removed) : draftPath(draftId);
  const onRemovedPage = currentIs(pathname, removedPath) || Boolean(removed && findAddedPageByPath([removed], pathname));
  if (!onRemovedPage) return null;
  const segments = segmentsOf(state);
  const parsed = removed ? splitSectionKey(removed.sectionKey) : null;
  const segment =
    findSegment(segments, parsed?.segmentId) ??
    findSegment(segments, state.activeSegmentId) ??
    segments[0];
  if (!segment) return replaceTo("/");
  const remainingAdded = state.addedNavItems.filter(item => item.id !== draftId);
  const to = survivingPathAfterRemoval({
    removedPath,
    sectionTitle: parsed?.title ?? "",
    segment,
    hiddenNavItems: state.hiddenNavItems,
    addedNavItems: remainingAdded,
    addedNavGroups: state.addedNavGroups,
    navOrder: state.navOrder,
    orderAddedNavItems: state.addedNavItems,
  });
  return replaceTo(safeTarget(to, pathname, { ...state, addedNavItems: remainingAdded }));
}

/**
 * Plan the redirect after every page in a section is gone. Sections cannot
 * currently be deleted from the sidebar; this is the fallback if they are.
 */
export function planAfterRemovingSection(
  pathname: string,
  segmentId: string,
  sectionTitle: string,
  state: NavDeletionState,
): NavReplaceRedirect | null {
  const segments = segmentsOf(state);
  const segment = findSegment(segments, segmentId);
  if (!segment) return null;
  const section = segment.nav.find(entry => entry.title === sectionTitle);
  const sectionKey = `${segment.id}:${sectionTitle}`;
  const sectionPaths = [
    ...(section?.items.map(item => item.path) ?? []),
    ...state.addedNavItems.filter(item => item.sectionKey === sectionKey).map(item => addedPagePath(item)),
  ];
  if (!sectionPaths.some(path => currentIs(pathname, path))) return null;

  const hidden = hiddenSet(state.hiddenNavItems);
  for (const item of section?.items ?? []) hidden.add(hiddenNavKey(segment.id, item.path));
  const remainingAdded = state.addedNavItems.filter(item => item.sectionKey !== sectionKey);
  const remaining = visibleNavPages(segment, hidden, remainingAdded, navExtras(state));
  const to = firstSurvivingPath(remaining, segment.defaultPath || "/");
  return replaceTo(safeTarget(to, pathname, {
    ...state,
    hiddenNavItems: hidden,
    addedNavItems: remainingAdded,
  }));
}

export function isUnavailableNavPath(pathname: string, state: NavDeletionState): boolean {
  const path = normalizeNavPath(pathname);
  if (findAddedPageByPath(state.addedNavItems, path)) return false;
  const draftId = draftIdFromPath(path, state.addedNavItems);
  if (draftId) {
    return !state.addedNavItems.some(item => item.id === draftId);
  }
  if (isSidebarDraftPath(path)) return true;

  const segments = segmentsOf(state);
  const located = builtinLocation(path, segments);
  if (!located) return false;
  return hiddenSet(state.hiddenNavItems).has(hiddenNavKey(located.segment.id, located.path));
}

/**
 * Direct visit (or leftover view) of a deleted draft or hidden built-in page.
 * Imported component URLs and other non-nav routes are left alone.
 */
export function redirectForUnavailableNavPath(
  pathname: string,
  state: NavDeletionState,
): NavReplaceRedirect | null {
  const aliasRedirect = redirectForAddedPagePath(pathname, state.addedNavItems);
  if (aliasRedirect) return replaceTo(aliasRedirect);
  if (!isUnavailableNavPath(pathname, state)) return null;

  const path = normalizeNavPath(pathname);
  const segments = segmentsOf(state);
  const draftId = draftIdFromPath(path, state.addedNavItems);

  if (draftId || isSidebarDraftPath(path)) {
    const draft = state.addedNavItems.find(item => item.id === draftId);
    const parsed = draft ? splitSectionKey(draft.sectionKey) : null;
    const segment =
      findSegment(segments, parsed?.segmentId) ??
      findSegment(segments, state.activeSegmentId) ??
      matchDesignSystem(path) ??
      segments[0];
    if (!segment) return replaceTo("/");
    if (draft && parsed) {
      return replaceTo(
        survivingPathAfterRemoval({
          removedPath: path,
          sectionTitle: parsed.title,
          segment,
          hiddenNavItems: state.hiddenNavItems,
          addedNavItems: state.addedNavItems.filter(item => item.id !== draftId),
          addedNavGroups: state.addedNavGroups,
          navOrder: state.navOrder,
        }),
      );
    }
    const remaining = visibleNavPages(segment, state.hiddenNavItems, state.addedNavItems, navExtras(state));
    return replaceTo(safeTarget(
      firstSurvivingPath(remaining, segment.defaultPath || "/"),
      path,
      state,
    ));
  }

  const located = builtinLocation(path, segments);
  if (!located) return replaceTo("/");
  return planAfterHidingNavItem(path, located.segment.id, located.path, state)
    ?? replaceTo(safeTarget(located.segment.defaultPath || "/", path, state));
}
