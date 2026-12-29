import type { NavSection } from "../components/nav-data";
import { DRAFT_TITLE_FALLBACK, draftEditKeys, navLabelId, navSectionId } from "./docEdits";
import { buildSidebarTree, pagePath, type NavOrder } from "./navOrder";
import { addedPagePath, findAddedPageByPath } from "./addedPageSlug";

export interface AddedNavRef {
  id: string;
  sectionKey: string;
  slug?: string;
  path?: string;
  published?: boolean;
  aliases?: string[];
}

/** `(id, fallback) => stored text`, matching `EditModeContext.getContent`. */
export type LabelReader = (id: string, fallback: string) => string;

export interface TrailCrumb {
  label: string;
  path: string;
}

export interface PageNeighbors {
  prev: TrailCrumb | null;
  next: TrailCrumb | null;
}

function pathMatches(itemPath: string, pathname: string): boolean {
  return itemPath === "/" ? pathname === "/" : pathname === itemPath;
}

/** Sidebar drafts are `/drafts/:id`. The design system that added them is not in the URL. */
export function isSidebarDraftPath(pathname: string): boolean {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return path === "/drafts" || path.startsWith("/drafts/");
}

/**
 * Which design system the shell should show. A draft URL keeps the current system
 * so a page added under Mobile, Marketing, Data, or Internal stays in that nav.
 */
export function segmentForNavigation<T extends { id: string }>(
  pathname: string,
  fromUrl: T | undefined,
  current: T,
): T {
  if (!fromUrl || isSidebarDraftPath(pathname)) return current;
  return fromUrl;
}

function splitSectionKey(sectionKey: string): { segmentId: string; title: string } | null {
  const index = sectionKey.indexOf(":");
  if (index <= 0) return null;
  const segmentId = sectionKey.slice(0, index);
  const title = sectionKey.slice(index + 1);
  if (!segmentId || !title) return null;
  return { segmentId, title };
}

interface Located {
  segmentId: string;
  sectionTitle: string;
  /** Home omits the parent section from the trail, matching the previous trail. */
  includeSection: boolean;
  itemLabel: string;
  itemPath: string;
  itemEditId: string;
}

function locate(
  pathname: string,
  segmentId: string,
  nav: NavSection[],
  addedNavItems: AddedNavRef[],
): Located | null {
  for (const section of nav) {
    const item = section.items.find(entry => pathMatches(entry.path, pathname));
    if (!item) continue;
    return {
      segmentId,
      sectionTitle: section.title,
      includeSection: item.path !== "/",
      itemLabel: item.label,
      itemPath: item.path,
      itemEditId: navLabelId(item.path),
    };
  }

  const draft = findAddedPageByPath(addedNavItems, pathname);
  if (!draft) return null;
  const parsed = splitSectionKey(draft.sectionKey);
  const ownerId = parsed?.segmentId ?? segmentId;
  const sectionTitle =
    parsed?.title ??
    nav.find(section => `${segmentId}:${section.title}` === draft.sectionKey)?.title ??
    "";
  return {
    segmentId: ownerId,
    sectionTitle,
    includeSection: sectionTitle.length > 0,
    itemLabel: DRAFT_TITLE_FALLBACK,
    itemPath: addedPagePath(draft),
    itemEditId: draftEditKeys(draft.id).title,
  };
}

function sectionCrumb(located: Located, read: LabelReader): TrailCrumb {
  return {
    label: read(navSectionId(located.segmentId, located.sectionTitle), located.sectionTitle),
    path: "#",
  };
}

function itemCrumb(located: Located, read: LabelReader): TrailCrumb {
  return {
    label: read(located.itemEditId, located.itemLabel),
    path: located.itemPath,
  };
}

/**
 * Breadcrumb labels for the current page. Page and section names come from the
 * same edit keys the sidebar writes (`nav-label-*`, `nav-section-*`,
 * `nav-label-added-*`), so a rename shows up here before it is saved and after reload.
 */
export function breadcrumbTrail(
  pathname: string,
  segmentId: string,
  nav: NavSection[],
  addedNavItems: AddedNavRef[],
  read: LabelReader,
): TrailCrumb[] {
  const located = locate(pathname, segmentId, nav, addedNavItems);
  if (!located) return [];
  const crumbs: TrailCrumb[] = [];
  if (located.includeSection) crumbs.push(sectionCrumb(located, read));
  crumbs.push(itemCrumb(located, read));
  return crumbs;
}

/** Section name in the phone header. Home still names its section. */
export function sectionLabelForPath(
  pathname: string,
  segmentId: string,
  nav: NavSection[],
  addedNavItems: AddedNavRef[],
  read: LabelReader,
): string {
  const located = locate(pathname, segmentId, nav, addedNavItems);
  if (!located || !located.sectionTitle) return "";
  return sectionCrumb(located, read).label;
}

/** Previous and next pages, in sidebar order, with edited item names. */
export function pageNeighbors(
  pathname: string,
  nav: NavSection[],
  read: LabelReader,
  addedNavItems: AddedNavRef[] = [],
  segmentId?: string,
  order?: NavOrder,
): PageNeighbors {
  const allItems = segmentId && order
    ? buildSidebarTree({ nav, segmentId, addedNavItems, order }).flatMap(section =>
      section.pages.map(page => ({
        label: page.kind === "builtin" ? page.item.label : DRAFT_TITLE_FALLBACK,
        path: pagePath(page),
        editId: page.kind === "builtin" ? navLabelId(page.item.path) : draftEditKeys(page.id).title,
      })),
    )
    : nav.flatMap(section => {
      const items = section.items.map(item => ({
        label: item.label,
        path: item.path,
        editId: navLabelId(item.path),
      }));
      const sectionKey = segmentId ? `${segmentId}:${section.title}` : "";
      for (const added of addedNavItems) {
        if (sectionKey && added.sectionKey !== sectionKey) continue;
        if (!sectionKey && !added.sectionKey.endsWith(`:${section.title}`)) continue;
        items.push({
          label: DRAFT_TITLE_FALLBACK,
          path: addedPagePath(added),
          editId: draftEditKeys(added.id).title,
        });
      }
      return items;
    });
  const currentIdx = allItems.findIndex(item => pathMatches(item.path, pathname));
  const toCrumb = (item: { label: string; path: string; editId: string }): TrailCrumb => ({
    label: read(item.editId, item.label),
    path: item.path,
  });
  return {
    prev: currentIdx > 0 ? toCrumb(allItems[currentIdx - 1]) : null,
    // findIndex is -1 for an imported page, which is not a neighbor of the first item.
    next: currentIdx >= 0 && currentIdx < allItems.length - 1 ? toCrumb(allItems[currentIdx + 1]) : null,
  };
}
