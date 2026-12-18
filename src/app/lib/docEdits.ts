/**
 * Stable edit-mode keys for documentation copy.
 * Keys are stored in `doc_state.edits`. A key that changes orphans a saved edit,
 * so these builders are the only place that invents them.
 */

/** Edit mode turns on only for a caller who is allowed to edit. */
export function editingRequested(canEdit: boolean, requested: boolean): boolean {
  return requested === true && canEdit === true;
}

/**
 * Single-line fields commit on Enter. An IME uses that same key to confirm a
 * composition, so that keystroke must not blur the field.
 */
export function shouldCommitOnEnter(
  event: { key: string; isComposing?: boolean; keyCode?: number },
  singleLine: boolean,
): boolean {
  if (!singleLine || event.key !== "Enter") return false;
  if (event.isComposing || event.keyCode === 229) return false;
  return true;
}

export function editSlug(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "item";
}

/** Route → page id. The path includes the design system, so pages never share a key. */
export function pageIdFromPath(pathname: string): string {
  const path = pathname.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
  return `page-${editSlug(path || "home")}`;
}

export function placeholderEditKeys(pathname: string) {
  const pageId = pageIdFromPath(pathname);
  return {
    pageId,
    title: `${pageId}-title`,
    description: `${pageId}-description`,
    bodyTitle: `${pageId}-body-title`,
    body: `${pageId}-body`,
  };
}

export const PLACEHOLDER_SECTION_TITLE = "Documentation";
export const PLACEHOLDER_BODY_FALLBACK = "Write the documentation for this page.";

export function placeholderBodyAuthored(body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length > 0 && trimmed !== PLACEHOLDER_BODY_FALLBACK;
}

export function placeholderIsStub(input: {
  description: string;
  descriptionFallback: string;
  body: string;
  sectionTitle: string;
}): boolean {
  const descriptionChanged = input.description.trim() !== input.descriptionFallback.trim();
  const sectionChanged = input.sectionTitle.trim() !== PLACEHOLDER_SECTION_TITLE;
  return !descriptionChanged && !sectionChanged && !placeholderBodyAuthored(input.body);
}

/** Show the written section once the heading or body is no longer the empty-state copy. */
export function placeholderShowsBody(input: { body: string; sectionTitle: string }): boolean {
  const sectionChanged = input.sectionTitle.trim() !== PLACEHOLDER_SECTION_TITLE;
  return sectionChanged || placeholderBodyAuthored(input.body);
}

export const DRAFT_TITLE_FALLBACK = "New page";
export const DRAFT_DESCRIPTION_FALLBACK =
  "This page was created in edit mode. Switch to edit mode to add a description and content.";
export const DRAFT_SECTION_TITLE_FALLBACK = "Overview";
export const DRAFT_BODY_FALLBACK =
  "Content area — switch to Edit mode to add sections and body copy.";

/** Title key matches the sidebar label for this draft (`nav-label-added-${id}`). */
export function draftEditKeys(id: string) {
  return {
    title: `nav-label-added-${id}`,
    description: `draft-${id}-description`,
    sectionTitle: `draft-${id}-section-title`,
    body: `draft-${id}-body`,
  };
}

export function draftShowsPlaceholder(input: { sectionTitle: string; body: string }): boolean {
  return (
    input.sectionTitle.trim() === DRAFT_SECTION_TITLE_FALLBACK &&
    input.body.trim() === DRAFT_BODY_FALLBACK
  );
}

/**
 * Section ids that already exist on more than one page. Their old keys
 * (`section-${id}-title`) were shared, so a saved edit cannot be attributed
 * to one page. Those pages start from their source copy under a page-scoped key.
 */
const SHARED_SECTION_IDS = new Set(["usage", "scale", "accessibility"]);

export function sectionEditKeys(pageId: string, sectionId: string) {
  return {
    title: `${pageId}-section-${sectionId}-title`,
    description: `${pageId}-section-${sectionId}-description`,
    legacyTitle: `section-${sectionId}-title`,
    legacyDescription: `section-${sectionId}-description`,
  };
}

/** Prefer a page-scoped edit. Unique sections still read the previous shared key. */
export function sectionTextDefault(
  read: (id: string, fallback: string) => string,
  sectionId: string,
  source: string,
  legacyId: string,
): string {
  if (SHARED_SECTION_IDS.has(sectionId)) return source;
  return read(legacyId, source);
}

export function bulletEditKey(pageId: string, listId: string, index: number): string {
  return `${pageId}-${listId}-item-${index}`;
}

export function propDescriptionKey(pageId: string, prop: string): string {
  return `${pageId}-prop-${prop}-description`;
}

export function calloutEditKey(pageId: string, id: string): string {
  return `${pageId}-callout-${id}`;
}

export function fieldEditKey(pageId: string, ...parts: string[]): string {
  return [pageId, ...parts.map(part => editSlug(part))].join("-");
}

/** Stable key for a nav item's label edit. Shared with the sidebar. */
export function navLabelId(path: string): string {
  return `nav-label-${path}`;
}

/** Stable key for a sidebar section title. Shared with the sidebar. */
export function navSectionId(segmentId: string, title: string): string {
  return `nav-section-${segmentId}-${title.toLowerCase().replace(/\s+/g, "-")}`;
}
