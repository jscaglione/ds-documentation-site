import { APP_BASE_PATH, normalizeNavPath } from "./navDeletion";

/** site_settings key. Public read, admin write — same policies as main_navigation. */
export const BRANDING_KEY = "branding";

/** Last resolved branding, so a returning visitor does not flash the default. */
export const BRANDING_CACHE_KEY = "ds-branding";

/** Current header fallback when nothing is stored. */
export const DEFAULT_BRAND_NAME = "DS Docs";

/** Built-in 2×2 mark. Stored as this id, or omitted. */
export const DEFAULT_BRAND_ICON = "default";

export const BRAND_NAME_MAX = 60;
export const BRAND_VERSION_MAX = 20;
export const LEGACY_WORKSPACE_NAME_KEY = "workspace-name";

/**
 * Lucide icons already documented on the Icons page, plus a few marks that
 * read well at 16px in the header. Upload is not offered: a public Storage
 * bucket would need a migration, and SVG uploads need sanitizing.
 */
export const BRAND_ICON_IDS = [
  DEFAULT_BRAND_ICON,
  "Layers",
  "Grid",
  "Box",
  "Component",
  "Palette",
  "Sparkles",
  "Star",
  "Zap",
  "Hexagon",
  "Triangle",
  "Circle",
  "Square",
  "Home",
  "BookOpen",
  "LayoutGrid",
  "Blocks",
  "Gem",
  "Aperture",
  "Command",
] as const;

export type BrandIconId = (typeof BRAND_ICON_IDS)[number];

export interface Branding {
  name: string;
  icon: BrandIconId;
  /** Optional design-system version. Empty means the header badge stays hidden. */
  version: string;
}

export const DEFAULT_BRANDING: Branding = {
  name: DEFAULT_BRAND_NAME,
  icon: DEFAULT_BRAND_ICON,
  version: "",
};

const ICON_SET = new Set<string>(BRAND_ICON_IDS);

export function isBrandIconId(value: unknown): value is BrandIconId {
  return typeof value === "string" && ICON_SET.has(value);
}

export function validateBrandName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a design system name.";
  if (trimmed.length < 2) return "Use at least 2 characters.";
  if (trimmed.length > BRAND_NAME_MAX) return `Use ${BRAND_NAME_MAX} characters or fewer.`;
  return null;
}

export function normalizeBrandVersion(version: string | null | undefined): string {
  return (version ?? "").trim();
}

export function validateBrandVersion(version: string): string | null {
  const trimmed = normalizeBrandVersion(version);
  if (!trimmed) return null;
  if (trimmed.length > BRAND_VERSION_MAX) return `Use ${BRAND_VERSION_MAX} characters or fewer.`;
  return null;
}

/** Header badge text. A leading v is shown once; empty input hides the badge. */
export function displayBrandVersion(version: string | null | undefined): string | null {
  const trimmed = normalizeBrandVersion(version);
  if (!trimmed) return null;
  const rest = trimmed.replace(/^[vV]/, "");
  return rest ? `v${rest}` : "v";
}

export function parseBranding(raw: unknown): Branding | null {
  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      value = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (!name || name.length > BRAND_NAME_MAX) return null;
  const icon = isBrandIconId(record.icon) ? record.icon : DEFAULT_BRAND_ICON;
  const rawVersion = typeof record.version === "string" ? normalizeBrandVersion(record.version) : "";
  const version = rawVersion.length <= BRAND_VERSION_MAX ? rawVersion : "";
  return { name, icon, version };
}

export function serializeBranding(branding: Branding): string {
  const name = branding.name.trim();
  const icon = isBrandIconId(branding.icon) ? branding.icon : DEFAULT_BRAND_ICON;
  const version = normalizeBrandVersion(branding.version);
  return JSON.stringify(version ? { name, icon, version } : { name, icon });
}

/**
 * Display branding. A stored `branding` row wins. Otherwise a legacy
 * `workspace-name` from the setup wizard is used with the default icon.
 * Missing, invalid, or failed loads fall back to the current defaults.
 */
export function resolveBranding(input: {
  stored?: Branding | null;
  legacyName?: string | null;
}): Branding {
  if (input.stored?.name.trim()) {
    const version = normalizeBrandVersion(input.stored.version);
    return {
      name: input.stored.name.trim(),
      icon: isBrandIconId(input.stored.icon) ? input.stored.icon : DEFAULT_BRAND_ICON,
      version: version.length <= BRAND_VERSION_MAX ? version : "",
    };
  }
  const legacy = input.legacyName?.trim() ?? "";
  if (legacy) {
    return { name: legacy.slice(0, BRAND_NAME_MAX), icon: DEFAULT_BRAND_ICON, version: "" };
  }
  return { ...DEFAULT_BRANDING };
}

export function brandingFromSetup(input: { name: string; icon?: string | null; version?: string | null }): Branding {
  const name = input.name.trim() || DEFAULT_BRAND_NAME;
  const version = normalizeBrandVersion(input.version);
  return {
    name,
    icon: isBrandIconId(input.icon) ? input.icon : DEFAULT_BRAND_ICON,
    version: version.length <= BRAND_VERSION_MAX ? version : "",
  };
}

export function formatDocumentTitle(pageTitle: string | null | undefined, brandName: string): string {
  const brand = brandName.trim() || DEFAULT_BRAND_NAME;
  const page = pageTitle?.trim() ?? "";
  if (!page || page === brand) return brand;
  return `${page} · ${brand}`;
}

export function pageTitleForPath(pathname: string, heading?: string | null): string {
  const path = normalizeNavPath(pathname);
  if (path === "/admin" || path.startsWith("/admin/")) return "Settings";
  if (path === "/login") return "Sign in";
  if (path === "/forgot-password") return "Forgot password";
  if (path === "/reset-password") return "Reset password";
  if (path === "/") return "Overview";
  const fromHeading = heading?.replace(/\s+/g, " ").trim() ?? "";
  if (fromHeading) return fromHeading;
  const slug = path.split("/").filter(Boolean).pop() ?? "";
  if (!slug) return "Overview";
  return slug
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Favicon colors match the light-theme header mark. Data URIs ignore the deploy folder. */
const FAVICON_BG = "#2B3FE7";
const FAVICON_FG = "#FFFFFF";

const DEFAULT_MARK_INNER = `
  <rect x="8" y="8" width="6" height="6" fill="${FAVICON_FG}"/>
  <rect x="18" y="8" width="6" height="6" fill="${FAVICON_FG}" fill-opacity="0.7"/>
  <rect x="8" y="18" width="6" height="6" fill="${FAVICON_FG}" fill-opacity="0.7"/>
  <rect x="18" y="18" width="6" height="6" fill="${FAVICON_FG}"/>
`;

export function defaultFaviconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${FAVICON_BG}"/>${DEFAULT_MARK_INNER}</svg>`;
}

export function faviconSvgForIcon(icon: BrandIconId, lucideInner?: string | null): string {
  if (icon === DEFAULT_BRAND_ICON || !lucideInner) return defaultFaviconSvg();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${FAVICON_BG}"/><g transform="translate(4 4)" fill="none" stroke="${FAVICON_FG}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${lucideInner}</g></svg>`;
}

export function faviconDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function extractSvgInner(markup: string): string {
  const match = markup.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/i);
  return match?.[1]?.trim() ?? "";
}

export interface FaviconDocument {
  querySelector: (selector: string) => { setAttribute: (name: string, value: string) => void; rel?: string; type?: string; href?: string } | null;
  createElement: (tag: string) => { setAttribute: (name: string, value: string) => void; rel?: string; type?: string; href?: string };
  head: { appendChild: (node: unknown) => void };
}

export function applyFavicon(svg: string, doc: FaviconDocument | Document | undefined = typeof document === "undefined" ? undefined : document): void {
  if (!doc) return;
  const href = faviconDataUri(svg);
  let link = doc.querySelector("link[rel='icon']") as HTMLLinkElement | null;
  if (!link) {
    link = doc.createElement("link") as HTMLLinkElement;
    link.setAttribute("rel", "icon");
    doc.head.appendChild(link);
  }
  link.setAttribute("type", "image/svg+xml");
  link.setAttribute("href", href);
}

export function applyDocumentTitle(title: string, doc: { title: string } | undefined = typeof document === "undefined" ? undefined : document): void {
  if (!doc) return;
  doc.title = title;
}

export function readBrandingCache(storage: Pick<Storage, "getItem"> | undefined = safeLocalStorage()): Branding | null {
  if (!storage) return null;
  try {
    return parseBranding(storage.getItem(BRANDING_CACHE_KEY));
  } catch {
    return null;
  }
}

export function writeBrandingCache(
  branding: Branding,
  storage: Pick<Storage, "setItem"> | undefined = safeLocalStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(BRANDING_CACHE_KEY, serializeBranding(branding));
  } catch {
    // Private mode can block localStorage. The in-memory UI still works.
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function legacyWorkspaceName(edits: Record<string, string> | undefined): string | null {
  const name = edits?.[LEGACY_WORKSPACE_NAME_KEY]?.trim() ?? "";
  return name || null;
}

/** True when the current path is under the production folder prefix. */
export function pathHasAppBase(pathname: string): boolean {
  return pathname === APP_BASE_PATH || pathname.startsWith(`${APP_BASE_PATH}/`);
}
