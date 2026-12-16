// An identical copy lives at supabase/functions/_shared/componentName.ts.
// Edge Function deploys only bundle supabase/functions. Keep the two files the same.
// Next free page title and slug when an import collides with a page that
// already exists. "Button" stays "Button" until that title or slug is taken,
// then becomes "Button 2" / "button-2", then "Button 3", and so on.
// The lowest free number is used, so a gap is filled instead of skipped.

export interface ComponentIdentity {
  /** Base name, without a collision suffix. */
  name: string;
  /** Title to show, including " 2" when the base name was taken. */
  displayName: string;
  slug: string;
}

export interface TakenComponentNames {
  displayNames?: Iterable<string>;
  slugs?: Iterable<string>;
}

export function slugifyComponentName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "component";
}

export function nextAvailableComponent(
  name: string,
  taken: TakenComponentNames = {},
): ComponentIdentity {
  const baseName = name.trim() || "Component";
  const baseSlug = slugifyComponentName(baseName);
  const displayNames = new Set(
    [...(taken.displayNames ?? [])].map(label => label.trim().toLowerCase()),
  );
  const slugs = new Set(
    [...(taken.slugs ?? [])].map(slug => slug.trim().toLowerCase()),
  );

  const free = (displayName: string, slug: string) =>
    !displayNames.has(displayName.trim().toLowerCase()) && !slugs.has(slug);

  if (free(baseName, baseSlug)) {
    return { name: baseName, displayName: baseName, slug: baseSlug };
  }

  for (let n = 2; n < 10000; n++) {
    const displayName = `${baseName} ${n}`;
    const slug = `${baseSlug}-${n}`;
    if (free(displayName, slug)) {
      return { name: baseName, displayName, slug };
    }
  }

  throw new Error(`No free page name for ${baseName}`);
}
