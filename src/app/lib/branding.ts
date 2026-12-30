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

/** Public Storage bucket for uploaded branding icons. */
export const BRANDING_BUCKET = "branding";

/** Header mark height, shared by preset tiles and uploaded logos. */
export const BRAND_MARK_SIZE = 28;

/** Caps a wide uploaded logo so it cannot crowd the header on a phone. */
export const BRAND_UPLOAD_MAX_WIDTH = 96;
export const BRAND_UPLOAD_MAX_WIDTH_MOBILE = 72;

/**
 * Lucide icons already documented on the Icons page, plus a few marks that
 * read well at 16px in the header.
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

export interface BrandPresetIcon {
  type: "preset";
  name: BrandIconId;
}

export interface BrandUploadIcon {
  type: "upload";
  path: string;
  width?: number;
  height?: number;
  mime?: string;
  updatedAt: string;
  /** Preset restored by Remove. Defaults to the built-in mark. */
  fallbackPreset?: BrandIconId;
}

export type BrandIcon = BrandPresetIcon | BrandUploadIcon;

export interface Branding {
  name: string;
  icon: BrandIcon;
  /** Optional design-system version. Empty means the header badge stays hidden. */
  version: string;
}

export const DEFAULT_BRAND_ICON_VALUE: BrandPresetIcon = { type: "preset", name: DEFAULT_BRAND_ICON };

export const DEFAULT_BRANDING: Branding = {
  name: DEFAULT_BRAND_NAME,
  icon: DEFAULT_BRAND_ICON_VALUE,
  version: "",
};

const ICON_SET = new Set<string>(BRAND_ICON_IDS);
const UPLOAD_PATH = /^icon\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/;
const UPLOAD_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

export function isBrandIconId(value: unknown): value is BrandIconId {
  return typeof value === "string" && ICON_SET.has(value);
}

export function presetBrandIcon(name: BrandIconId = DEFAULT_BRAND_ICON): BrandPresetIcon {
  return { type: "preset", name: isBrandIconId(name) ? name : DEFAULT_BRAND_ICON };
}

export function isUploadBrandIcon(icon: BrandIcon | null | undefined): icon is BrandUploadIcon {
  return Boolean(icon && icon.type === "upload");
}

export function brandIconPresetName(icon: BrandIcon | BrandIconId | null | undefined): BrandIconId {
  const parsed = parseBrandIcon(icon);
  if (parsed.type === "preset") return parsed.name;
  return isBrandIconId(parsed.fallbackPreset) ? parsed.fallbackPreset : DEFAULT_BRAND_ICON;
}

export function brandingIconsEqual(a: BrandIcon, b: BrandIcon): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "preset" && b.type === "preset") return a.name === b.name;
  if (a.type === "upload" && b.type === "upload") {
    return a.path === b.path && a.updatedAt === b.updatedAt;
  }
  return false;
}

export function isSafeBrandingPath(path: unknown): path is string {
  return typeof path === "string" && UPLOAD_PATH.test(path) && !path.includes("..");
}

/**
 * Accepts a 2.22.0 preset string, a preset object, or an upload object.
 * Unknown values fall back to the default mark.
 */
export function parseBrandIcon(raw: unknown): BrandIcon {
  if (isBrandIconId(raw)) return presetBrandIcon(raw);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return presetBrandIcon();
  const record = raw as Record<string, unknown>;
  if (record.type === "preset") {
    return presetBrandIcon(isBrandIconId(record.name) ? record.name : DEFAULT_BRAND_ICON);
  }
  if (record.type === "upload" && isSafeBrandingPath(record.path)) {
    const upload: BrandUploadIcon = {
      type: "upload",
      path: record.path,
      updatedAt: typeof record.updatedAt === "string" && record.updatedAt.trim()
        ? record.updatedAt.trim()
        : "0",
    };
    if (typeof record.width === "number" && Number.isFinite(record.width) && record.width > 0) {
      upload.width = Math.round(record.width);
    }
    if (typeof record.height === "number" && Number.isFinite(record.height) && record.height > 0) {
      upload.height = Math.round(record.height);
    }
    if (typeof record.mime === "string" && UPLOAD_MIME.has(record.mime)) {
      upload.mime = record.mime;
    }
    if (isBrandIconId(record.fallbackPreset)) upload.fallbackPreset = record.fallbackPreset;
    return upload;
  }
  return presetBrandIcon();
}

export function serializeBrandIcon(icon: BrandIcon | BrandIconId | unknown): BrandIcon {
  return parseBrandIcon(icon);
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
  const icon = parseBrandIcon(record.icon);
  const rawVersion = typeof record.version === "string" ? normalizeBrandVersion(record.version) : "";
  const version = rawVersion.length <= BRAND_VERSION_MAX ? rawVersion : "";
  return { name, icon, version };
}

export function serializeBranding(branding: Branding): string {
  const name = branding.name.trim();
  const icon = parseBrandIcon(branding.icon);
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
      icon: parseBrandIcon(input.stored.icon),
      version: version.length <= BRAND_VERSION_MAX ? version : "",
    };
  }
  const legacy = input.legacyName?.trim() ?? "";
  if (legacy) {
    return { name: legacy.slice(0, BRAND_NAME_MAX), icon: presetBrandIcon(), version: "" };
  }
  return { ...DEFAULT_BRANDING, icon: presetBrandIcon() };
}

export function brandingFromSetup(input: {
  name: string;
  icon?: BrandIcon | BrandIconId | string | null;
  version?: string | null;
}): Branding {
  const name = input.name.trim() || DEFAULT_BRAND_NAME;
  const version = normalizeBrandVersion(input.version);
  return {
    name,
    icon: parseBrandIcon(input.icon),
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

export function faviconSvgForIcon(icon: BrandIcon | BrandIconId, lucideInner?: string | null): string {
  const name = brandIconPresetName(icon);
  if (name === DEFAULT_BRAND_ICON || !lucideInner) return defaultFaviconSvg();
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

export function applyFaviconHref(
  href: string,
  type: string,
  doc: FaviconDocument | Document | undefined = typeof document === "undefined" ? undefined : document,
): void {
  if (!doc) return;
  let link = doc.querySelector("link[rel='icon']") as HTMLLinkElement | null;
  if (!link) {
    link = doc.createElement("link") as HTMLLinkElement;
    link.setAttribute("rel", "icon");
    doc.head.appendChild(link);
  }
  link.setAttribute("type", type);
  link.setAttribute("href", href);
}

export function applyFavicon(svg: string, doc: FaviconDocument | Document | undefined = typeof document === "undefined" ? undefined : document): void {
  applyFaviconHref(faviconDataUri(svg), "image/svg+xml", doc);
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

export function brandingIconPublicUrl(
  icon: BrandUploadIcon,
  supabaseUrl: string | undefined = typeof import.meta === "undefined" ? undefined : (import.meta.env.VITE_SUPABASE_URL as string | undefined),
): string | null {
  const preview = previewBrandIconUrl(icon.path);
  if (preview) return preview;
  const base = supabaseUrl?.replace(/\/$/, "");
  if (!base || !isSafeBrandingPath(icon.path)) return null;
  const encoded = icon.path.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${BRANDING_BUCKET}/${encoded}?v=${encodeURIComponent(icon.updatedAt)}`;
}

/** Local screenshot previews register data URLs here. Empty in production. */
const previewIconUrls = new Map<string, string>();

export function setPreviewBrandIconUrl(path: string, url: string | null): void {
  if (!url) previewIconUrls.delete(path);
  else previewIconUrls.set(path, url);
}

export function previewBrandIconUrl(path: string): string | null {
  return previewIconUrls.get(path) ?? null;
}

export const FAVICON_UPLOAD_SIZE = 64;

export interface FaviconCanvas {
  width: number;
  height: number;
  getContext: (id: "2d") => {
    clearRect: (x: number, y: number, w: number, h: number) => void;
    drawImage: (image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number) => void;
  } | null;
  toDataURL: (type?: string) => string;
}

/** Draw an uploaded icon into a square PNG favicon, preserving aspect ratio. */
export function faviconPngFromImage(
  image: { width: number; height: number },
  canvas: FaviconCanvas,
  size = FAVICON_UPLOAD_SIZE,
): string | null {
  const ctx = canvas.getContext("2d");
  if (!ctx || image.width <= 0 || image.height <= 0) return null;
  canvas.width = size;
  canvas.height = size;
  ctx.clearRect(0, 0, size, size);
  const scale = Math.min(size / image.width, size / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image as CanvasImageSource, (size - dw) / 2, (size - dh) / 2, dw, dh);
  try {
    const href = canvas.toDataURL("image/png");
    return href.startsWith("data:image/png") ? href : null;
  } catch {
    return null;
  }
}

export async function faviconPngFromUrl(
  url: string,
  createCanvas: () => FaviconCanvas = () => document.createElement("canvas"),
  loadImage: (src: string) => Promise<{ width: number; height: number }> = loadFaviconImage,
): Promise<string | null> {
  try {
    const image = await loadImage(url);
    return faviconPngFromImage(image, createCanvas());
  } catch {
    return null;
  }
}

function loadFaviconImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("favicon image failed"));
    image.src = src;
  });
}
