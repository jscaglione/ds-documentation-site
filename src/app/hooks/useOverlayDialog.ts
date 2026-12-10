import { RefObject, useEffect, useRef } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function listFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => {
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.closest("[inert]")) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

/**
 * While `active`, lock body scroll, move focus into the container, trap Tab,
 * and close on Escape. On deactivate, return focus to `returnFocusRef`.
 */
export function useOverlayDialog({
  active,
  containerRef,
  returnFocusRef,
  onClose,
  alsoFocusRef,
}: {
  active: boolean;
  containerRef: RefObject<HTMLElement | null>;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Extra control (the launcher button) included in the Tab cycle. */
  alsoFocusRef?: RefObject<HTMLElement | null>;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasActive = useRef(false);

  useEffect(() => {
    if (!active) {
      if (wasActive.current) returnFocusRef.current?.focus();
      wasActive.current = false;
      return;
    }

    wasActive.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const container = containerRef.current;
    const focusables = container ? listFocusable(container) : [];
    (focusables[0] ?? container)?.focus();

    function cycleItems(root: HTMLElement): HTMLElement[] {
      const inside = listFocusable(root);
      const extra = alsoFocusRef?.current;
      if (!extra || inside.includes(extra)) return inside;
      if (extra.hasAttribute("inert") || extra.closest("[inert]")) return inside;
      const style = window.getComputedStyle(extra);
      if (style.display === "none" || style.visibility === "hidden") return inside;
      return [extra, ...inside];
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const root = containerRef.current;
      if (!root) return;
      const items = cycleItems(root);
      if (items.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      // The launcher sits in the header, ahead of other header controls, so the
      // browser's natural Tab order would stop on those before the drawer.
      // Move focus ourselves and keep it inside the drawer plus that button.
      event.preventDefault();
      const current = document.activeElement as HTMLElement | null;
      let index = current ? items.indexOf(current) : -1;
      if (index === -1) index = event.shiftKey ? 0 : items.length - 1;
      const next = event.shiftKey
        ? items[(index - 1 + items.length) % items.length]
        : items[(index + 1) % items.length];
      next.focus();
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active, alsoFocusRef, containerRef, returnFocusRef]);
}
