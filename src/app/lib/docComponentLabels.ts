import { useEffect, useState } from "react";
import type { ImportedProse } from "./docComponentProse";

/**
 * In-memory titles for imported components, keyed by slug.
 * The page writes here as soon as a title is committed, so a list that is
 * still mounted (the drafts page) can show the new name without a reload.
 * A full reload reads the saved row again.
 */
type Listener = () => void;

const labels = new Map<string, string>();
const proseBySlug = new Map<string, ImportedProse>();
const listeners = new Set<Listener>();

function publish(slug: string, prose: ImportedProse): void {
  const prev = proseBySlug.get(slug);
  if (
    prev
    && prev.displayName === prose.displayName
    && prev.description === prose.description
    && prev.body === prose.body
  ) return;
  proseBySlug.set(slug, prose);
  labels.set(slug, prose.displayName);
  for (const listener of listeners) listener();
}

export function rememberDocComponentLabel(slug: string, displayName: string): void {
  const next = displayName.trim();
  if (!slug || !next) return;
  const current = proseBySlug.get(slug);
  publish(slug, {
    displayName: next,
    description: current?.description ?? "",
    body: current?.body ?? "",
  });
}

/** Remembers the title and the prose together, so a remount can show the edit before a refetch lands. */
export function rememberImportedProse(slug: string, prose: ImportedProse): void {
  const displayName = prose.displayName.trim();
  if (!slug || !displayName) return;
  publish(slug, {
    displayName,
    description: prose.description.trim(),
    body: prose.body.trim(),
  });
}

export function readImportedProse(slug: string): ImportedProse | null {
  const prose = proseBySlug.get(slug);
  return prose ? { ...prose } : null;
}

/** Drops a session title, for example after its draft is discarded. */
export function forgetImportedProse(slug: string): void {
  if (!proseBySlug.has(slug) && !labels.has(slug)) return;
  proseBySlug.delete(slug);
  labels.delete(slug);
  for (const listener of listeners) listener();
}

export function readDocComponentLabel(slug: string, fallback: string): string {
  return labels.get(slug) ?? fallback;
}

export function subscribeDocComponentLabels(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDocComponentLabel(slug: string, fallback: string): string {
  const [label, setLabel] = useState(() => readDocComponentLabel(slug, fallback));
  useEffect(() => {
    setLabel(readDocComponentLabel(slug, fallback));
    return subscribeDocComponentLabels(() => {
      setLabel(readDocComponentLabel(slug, fallback));
    });
  }, [slug, fallback]);
  return label;
}
