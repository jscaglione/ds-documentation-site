import { useEffect } from "react";
import { useLocation } from "react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import {
  applyDocumentTitle,
  applyFavicon,
  applyFaviconHref,
  brandingIconPublicUrl,
  DEFAULT_BRAND_ICON,
  extractSvgInner,
  faviconPngFromUrl,
  faviconSvgForIcon,
  formatDocumentTitle,
  isUploadBrandIcon,
  pageTitleForPath,
  parseBrandIcon,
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
  const icon = parseBrandIcon(branding.icon);

  useEffect(() => {
    const page = pageTitleForPath(location.pathname, headingFromDocument());
    applyDocumentTitle(formatDocumentTitle(page, branding.name));
  }, [branding.name, location.pathname]);

  useEffect(() => {
    let cancelled = false;
    async function syncFavicon() {
      if (isUploadBrandIcon(icon)) {
        const url = brandingIconPublicUrl(icon);
        if (url) {
          const png = await faviconPngFromUrl(url);
          if (cancelled) return;
          if (png) {
            applyFaviconHref(png, "image/png");
            return;
          }
          applyFaviconHref(url, icon.mime || "image/png");
          return;
        }
      }
      if (cancelled) return;
      const preset = icon.type === "preset" ? icon.name : (icon.fallbackPreset ?? DEFAULT_BRAND_ICON);
      applyFavicon(faviconSvgForIcon(preset, lucideInnerFor(preset)));
    }
    void syncFavicon();
    return () => {
      cancelled = true;
    };
  }, [icon]);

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
