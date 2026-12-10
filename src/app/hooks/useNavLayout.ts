import { useEffect, useState } from "react";

/** Phone drawer below 768, tablet rail from 768 to 1023, full sidebar at 1024+. */
export type NavLayout = "drawer" | "rail" | "full";

function readNavLayout(): NavLayout {
  if (typeof window === "undefined") return "full";
  if (window.matchMedia("(max-width: 767px)").matches) return "drawer";
  if (window.matchMedia("(max-width: 1023px)").matches) return "rail";
  return "full";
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
    return () => {
      phone.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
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
