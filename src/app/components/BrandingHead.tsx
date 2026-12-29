import { useEffect } from "react";
import { useLocation } from "react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import {
  applyDocumentTitle,
  applyFavicon,
  DEFAULT_BRAND_ICON,
  extractSvgInner,
  faviconSvgForIcon,
  formatDocumentTitle,
  pageTitleForPath,
} from "../lib/branding";
import { BRAND_LUCIDE_ICONS } from "./BrandMark";

function headingFromDocument(): string {
  if (typeof document === "undefined") return "";
  const heading = document.querySelector("#doc-content h1, main h1, h1");
  return heading?.textContent ?? "";
}

function lucideInnerFor(icon: string): string | null {
  if (icon === DEFAULT_BRAND_ICON) return null;
  const Icon = BRAND_LUCIDE_ICONS[icon as keyof typeof BRAND_LUCIDE_ICONS];
  if (!Icon) return null;
  return extractSvgInner(renderToStaticMarkup(<Icon size={24} />));
}

/** Keeps the tab title and favicon in sync with the resolved branding. */
export function BrandingHead() {
  const { branding } = useSiteSettings();
  const location = useLocation();

  useEffect(() => {
    const page = pageTitleForPath(location.pathname, headingFromDocument());
    applyDocumentTitle(formatDocumentTitle(page, branding.name));
    applyFavicon(faviconSvgForIcon(branding.icon, lucideInnerFor(branding.icon)));
  }, [branding.icon, branding.name, location.pathname]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.getElementById("doc-content") ?? document.body;
    if (!root) return;
    const observer = new MutationObserver(() => {
      const page = pageTitleForPath(location.pathname, headingFromDocument());
      applyDocumentTitle(formatDocumentTitle(page, branding.name));
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [branding.name, location.pathname]);

  return null;
}
