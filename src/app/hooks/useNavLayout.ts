import { useEffect, useState } from "react";

/** Phone drawer below 768, tablet rail from 768 to 1023, full sidebar at 1024+. */
export type NavLayout = "drawer" | "rail" | "full";

const LAYOUT_RANK: Record<NavLayout, number> = { drawer: 0, rail: 1, full: 2 };

export function navLayoutFromWidth(width: number): NavLayout {
  if (!Number.isFinite(width) || width <= 0) return "full";
  if (width < 768) return "drawer";
  if (width < 1024) return "rail";
  return "full";
}

function readViewportWidth(): number | null {
  if (typeof window === "undefined") return null;
  const widths = [window.innerWidth, document.documentElement?.clientWidth].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  if (widths.length === 0) return null;
  // Prefer the smaller reading so a stale desktop-sized value cannot keep the
  // persistent sidebar on screen after the CSS viewport has become a phone.
  return Math.min(...widths);
}

function readMatchMediaLayout(): NavLayout | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  if (window.matchMedia("(max-width: 767px)").matches) return "drawer";
  if (window.matchMedia("(max-width: 1023px)").matches) return "rail";
  return "full";
}

export function readNavLayout(): NavLayout {
  if (typeof window === "undefined") return "full";
  const width = readViewportWidth();
  const fromWidth = width == null ? null : navLayoutFromWidth(width);
  const fromMedia = readMatchMediaLayout();
  if (fromWidth && fromMedia) {
    return LAYOUT_RANK[fromWidth] < LAYOUT_RANK[fromMedia] ? fromWidth : fromMedia;
  }
  return fromWidth ?? fromMedia ?? "full";
}

export function useNavLayout(): NavLayout {
  const [layout, setLayout] = useState<NavLayout>(readNavLayout);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    const tablet = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const update = () => setLayout(readNavLayout());
    update();
    phone.addEventListener("change", update);
    tablet.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      phone.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);

  return layout;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return reduced;
}
