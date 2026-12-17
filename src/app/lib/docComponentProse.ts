/** Title, overview, and usage notes for one imported component page. */
export interface ImportedProse {
  displayName: string;
  description: string;
  body: string;
}

export interface DocComponentProseUpdate {
  display_name: string;
  content: Record<string, unknown>;
}

export interface DocComponentProseStore {
  readContent(id: string): Promise<unknown>;
  writeUpdate(id: string, update: DocComponentProseUpdate): Promise<void>;
}

export interface ImportedProseEdit {
  prose: ImportedProse;
  /** True when the draft title was empty and the saved title was kept. */
  titleReverted: boolean;
  /** True when title, overview, or usage notes differ from the last save. */
  changed: boolean;
}

const EMPTY_TITLE = "A component title is required.";

/** Edit mode only unlocks prose when the viewer is allowed to edit. */
export function canEditImportedProse(isEditing: boolean, canEdit: boolean): boolean {
  return isEditing && canEdit;
}

function plainContent(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

/**
 * Column update for a prose save. `display_name` and `content` are the only
 * keys. Description and body replace those two content fields; every other
 * content key is copied through. Slug is not part of this object.
 */
export function buildDocComponentProseUpdate(
  existingContent: unknown,
  prose: ImportedProse,
): DocComponentProseUpdate {
  const displayName = prose.displayName.trim();
  if (!displayName) throw new Error(EMPTY_TITLE);
  return {
    display_name: displayName,
    content: {
      ...plainContent(existingContent),
      description: prose.description.trim(),
      body: prose.body.trim(),
    },
  };
}

/** Normalizes a draft. An empty title keeps the previous title and does not count as a title change. */
export function applyImportedProseEdit(saved: ImportedProse, draft: ImportedProse): ImportedProseEdit {
  const titleReverted = draft.displayName.trim().length === 0;
  const prose: ImportedProse = {
    displayName: titleReverted ? (saved.displayName.trim() || "Component") : draft.displayName.trim(),
    description: draft.description.trim(),
    body: draft.body.trim(),
  };
  const changed =
    prose.displayName !== saved.displayName ||
    prose.description !== saved.description ||
    prose.body !== saved.body;
  return { prose, titleReverted, changed };
}

/**
 * Reads the current content, merges the prose, and writes `display_name` plus
 * that merged content. A blank title throws before either call.
 */
export async function saveDocComponentProseTo(
  store: DocComponentProseStore,
  id: string,
  prose: ImportedProse,
): Promise<DocComponentProseUpdate> {
  const displayName = prose.displayName.trim();
  if (!displayName) throw new Error(EMPTY_TITLE);
  const existing = await store.readContent(id);
  const update = buildDocComponentProseUpdate(existing, {
    displayName,
    description: prose.description,
    body: prose.body,
  });
  await store.writeUpdate(id, update);
  return update;
}
