import { ALL_DESIGN_SYSTEMS, DESIGN_SYSTEMS } from "../../design-systems/catalog";
import type { DesignSystem } from "../../design-systems/createDesignSystem";
import { dsPath } from "../../design-systems/createDesignSystem";
import { DRAFT_TITLE_FALLBACK, draftEditKeys, editSlug } from "./docEdits";
import { RESERVED_NAV_SLUGS } from "./mainNavigation";

export interface AddedPageRecord {
  id: string;
  sectionKey: string;
  slug?: string;
  path?: string;
  published?: boolean;
  aliases?: string[];
}

export interface AddedPageSlugContext {
  systems?: DesignSystem[];
  items: AddedPageRecord[];
  ignoreId?: string;
}

const EXTRA_RESERVED_PATHS = [
  "/components/drafts",
  "/drafts",
];

export function slugifyPageTitle(title: string): string {
  const ascii = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x00-\x7F]/g, " ");
  return editSlug(ascii);
}

export function sectionPathSegment(sectionTitle: string): string {
  const known: Record<string, string> = {
    "Getting Started": "getting-started",
    Foundations: "foundations",
    Components: "components",
    Resources: "resources",
  };
  return known[sectionTitle] ?? slugifyPageTitle(sectionTitle);
}

function splitSectionKey(sectionKey: string): { segmentId: string; title: string } | null {
  const index = sectionKey.indexOf(":");
  if (index <= 0) return null;
  const segmentId = sectionKey.slice(0, index);
  const title = sectionKey.slice(index + 1);
  if (!segmentId || !title) return null;
  return { segmentId, title };
}

function systemsOf(context: AddedPageSlugContext): DesignSystem[] {
  if (context.systems?.length) return context.systems;
  return ALL_DESIGN_SYSTEMS.length ? ALL_DESIGN_SYSTEMS : DESIGN_SYSTEMS;
}

export function addedPageBasePath(sectionKey: string, systems: DesignSystem[] = systemsOf({ items: [] })): string {
  const parsed = splitSectionKey(sectionKey);
  if (!parsed) return "";
  const system = systems.find(entry => entry.id === parsed.segmentId);
  return system?.basePath ?? "";
}

export function buildAddedPagePath(sectionKey: string, slug: string, systems?: DesignSystem[]): string {
  const parsed = splitSectionKey(sectionKey);
  const section = parsed ? sectionPathSegment(parsed.title) : "pages";
  return dsPath(addedPageBasePath(sectionKey, systems), section, slug);
}

export function legacyDraftPath(id: string): string {
  return `/drafts/${id}`;
}

export function addedPagePath(item: AddedPageRecord): string {
  return item.path || (item.slug ? buildAddedPagePath(item.sectionKey, item.slug) : legacyDraftPath(item.id));
}

export function addedPageAliases(item: AddedPageRecord): string[] {
  const aliases = new Set<string>([legacyDraftPath(item.id), ...(item.aliases ?? [])]);
  if (item.path) aliases.delete(item.path);
  return [...aliases];
}

export function normalizePagePath(path: string): string {
  const trimmed = (path.split(/[?#]/)[0] || "/").replace(/\/+$/, "");
  return trimmed || "/";
}

function normalizePath(path: string): string {
  return normalizePagePath(path);
}

/**
 * Current slug path plus every legacy URL for an added page:
 * `/drafts/<id>` and any earlier draft slugs kept for redirects.
 */
export function pageAliases(page: AddedPageRecord): string[] {
  const aliases = new Set<string>([
    normalizePath(addedPagePath(page)),
    normalizePath(legacyDraftPath(page.id)),
    ...(page.aliases ?? []).map(normalizePath),
  ]);
  return [...aliases];
}

/** Stable key for per-page CMS data. Added pages use their id; built-in pages keep the path. */
export function stablePageKey(pathname: string, items: AddedPageRecord[] = []): string {
  const item = findAddedPageByPath(items, pathname) ?? items.find(entry => entry.id === pathname);
  return item ? item.id : normalizePath(pathname);
}

/** Keys that identify a page when reading path-keyed blocks, TOC state, or edits. */
export function pageContentKeys(pathname: string, items: AddedPageRecord[] = []): string[] {
  const item = findAddedPageByPath(items, pathname) ?? items.find(entry => entry.id === pathname);
  if (!item) return [normalizePath(pathname)];
  return [item.id, ...pageAliases(item)];
}

export function contentKeyMatchesPage(
  storedKey: string,
  pathname: string,
  items: AddedPageRecord[] = [],
): boolean {
  const keys = new Set(pageContentKeys(pathname, items).map(key => (
    key.startsWith("/") ? normalizePath(key) : key
  )));
  const candidate = storedKey.startsWith("/") ? normalizePath(storedKey) : storedKey;
  return keys.has(candidate);
}

/**
 * Rewrite a stored page key onto the added page's stable id.
 * Built-in paths and keys for pages that no longer exist are left unchanged.
 */
export function migrateStoredPageKey(storedKey: string, items: AddedPageRecord[]): string {
  if (items.some(item => item.id === storedKey)) return storedKey;
  const item = findAddedPageByPath(items, storedKey);
  return item ? item.id : storedKey;
}

function builtinPaths(systems: DesignSystem[]): Set<string> {
  const paths = new Set<string>();
  for (const system of systems) {
    paths.add(normalizePath(system.defaultPath || "/"));
    for (const section of system.nav) {
      for (const item of section.items) paths.add(normalizePath(item.path));
    }
  }
  return paths;
}

function reservedPaths(systems: DesignSystem[]): Set<string> {
  const paths = new Set(EXTRA_RESERVED_PATHS.map(normalizePath));
  for (const slug of RESERVED_NAV_SLUGS) paths.add(`/${slug}`);
  for (const system of systems) {
    if (system.basePath) paths.add(normalizePath(system.basePath));
  }
  return paths;
}

function takenPaths(context: AddedPageSlugContext): Set<string> {
  const systems = systemsOf(context);
  const taken = builtinPaths(systems);
  for (const path of reservedPaths(systems)) taken.add(path);
  for (const item of context.items) {
    if (item.id === context.ignoreId) continue;
    taken.add(normalizePath(addedPagePath(item)));
    for (const alias of addedPageAliases(item)) taken.add(normalizePath(alias));
  }
  return taken;
}

export function uniqueAddedPageSlug(
  title: string,
  sectionKey: string,
  context: AddedPageSlugContext,
): { slug: string; path: string } {
  const systems = systemsOf(context);
  const base = slugifyPageTitle(title) || "page";
  const taken = takenPaths(context);
  let slug = base;
  let n = 2;
  let path = buildAddedPagePath(sectionKey, slug, systems);
  while (taken.has(normalizePath(path))) {
    slug = `${base}-${n}`;
    path = buildAddedPagePath(sectionKey, slug, systems);
    n += 1;
  }
  return { slug, path };
}

export function titleForAddedPage(item: AddedPageRecord, edits: Record<string, string> | undefined): string {
  return edits?.[draftEditKeys(item.id).title]?.trim() || DRAFT_TITLE_FALLBACK;
}

export function assignAddedPageSlug(
  item: AddedPageRecord,
  title: string,
  context: AddedPageSlugContext,
): AddedPageRecord {
  const next = uniqueAddedPageSlug(title, item.sectionKey, { ...context, ignoreId: item.id });
  const aliases = new Set(addedPageAliases(item));
  if (item.path && item.path !== next.path) aliases.add(item.path);
  aliases.delete(next.path);
  return {
    ...item,
    slug: next.slug,
    path: next.path,
    aliases: [...aliases],
    published: item.published === true,
  };
}

export function renameAddedPageSlug(
  item: AddedPageRecord,
  title: string,
  context: AddedPageSlugContext,
): AddedPageRecord {
  if (item.published) return item.path ? item : assignAddedPageSlug(item, title, context);
  return assignAddedPageSlug(item, title, context);
}

export function publishAddedPage(item: AddedPageRecord): AddedPageRecord {
  return { ...item, published: true };
}

export function hydrateAddedPageSlugs(
  items: AddedPageRecord[],
  edits: Record<string, string> | undefined,
  systems?: DesignSystem[],
): AddedPageRecord[] {
  const next: AddedPageRecord[] = [];
  for (const item of items) {
    const published = item.published ?? true;
    const withFlag = { ...item, published };
    if (withFlag.path && withFlag.slug) {
      next.push(withFlag);
      continue;
    }
    next.push(assignAddedPageSlug(withFlag, titleForAddedPage(withFlag, edits), {
      systems,
      items: [...next, ...items],
      ignoreId: item.id,
    }));
  }
  return next;
}

export function findAddedPageByPath(items: AddedPageRecord[], pathname: string): AddedPageRecord | null {
  const path = normalizePath(pathname);
  return items.find(item =>
    normalizePath(addedPagePath(item)) === path ||
    addedPageAliases(item).some(alias => normalizePath(alias) === path),
  ) ?? null;
}

export function redirectForAddedPagePath(pathname: string, items: AddedPageRecord[]): string | null {
  const item = findAddedPageByPath(items, pathname);
  if (!item) return null;
  const current = addedPagePath(item);
  return normalizePath(pathname) === normalizePath(current) ? null : current;
}

export function addedPageIdFromPath(pathname: string, items: AddedPageRecord[]): string | null {
  return findAddedPageByPath(items, pathname)?.id ?? null;
}
