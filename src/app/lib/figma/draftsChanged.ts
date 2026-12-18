/** The drafts page and token sections refetch when a JSON import writes rows. */
export const DRAFTS_CHANGED_EVENT = "ds-drafts-changed";

export function notifyDraftsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DRAFTS_CHANGED_EVENT));
}
