export type StorybookViewMode = "story" | "docs";

export interface ParsedStorybookRef {
  origin: string;
  storyId: string;
  viewMode: StorybookViewMode;
  sourceUrl: string;
}

/** Dev-only fallback. Production never uses this unless an admin or env var sets it. */
export const DEV_STORYBOOK_ORIGIN = "http://localhost:6006";

/** Keeps a subpath such as /ds-documentation-site/storybook, not just the host. */
export function storybookBaseFromUrl(url: URL): string {
  const path = url.pathname.replace(/\/(iframe|index)\.html$/i, "").replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

export function normalizeStorybookUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname) {
      return storybookBaseFromUrl(url);
    }
  } catch {
    // Not an absolute URL; the caller validates it.
  }
  return trimmed.replace(/\/+$/, "");
}

export function isHttpStorybookUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export function isLoopbackStorybookUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function readBuildEnv(): { url?: string; dev: boolean } {
  const env = import.meta.env;
  return {
    url: env?.VITE_STORYBOOK_URL as string | undefined,
    dev: Boolean(env?.DEV),
  };
}

/**
 * Site setting, then VITE_STORYBOOK_URL, then localhost only in dev.
 * Returns "" when production has none of those — callers must not iframe that.
 */
export function resolveStorybookOrigin(
  siteSetting: string | null | undefined,
  env: { url?: string | null; dev: boolean } = readBuildEnv(),
): string {
  const fromSite = normalizeStorybookUrl(siteSetting);
  if (fromSite && isHttpStorybookUrl(fromSite)) return fromSite;

  const fromEnv = normalizeStorybookUrl(env.url);
  if (fromEnv && isHttpStorybookUrl(fromEnv)) return fromEnv;

  if (env.dev) return DEV_STORYBOOK_ORIGIN;
  return "";
}

/**
 * The resolved site-wide origin wins, so an admin change retargets every embed.
 * With nothing resolved, a previously pasted non-local URL can still render.
 * A stored localhost origin never becomes an iframe in that case.
 */
export function originForEmbed(storedOrigin: string, resolvedOrigin: string): string {
  if (resolvedOrigin) return resolvedOrigin;
  const stored = normalizeStorybookUrl(storedOrigin);
  if (stored && isHttpStorybookUrl(stored) && !isLoopbackStorybookUrl(stored)) return stored;
  return "";
}

export function getDefaultStorybookOrigin(siteSetting?: string | null): string {
  return resolveStorybookOrigin(siteSetting);
}

export function isComponentDocsPath(pathname: string): boolean {
  return /(?:^|\/)components\//.test(pathname);
}

function stripSlashes(id: string): string {
  return id.replace(/^\/+|\/+$/g, "").replace(/\//g, "-");
}

export function parseStorybookInput(
  raw: string,
  fallbackOrigin = getDefaultStorybookOrigin(),
): ParsedStorybookRef | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    if (!fallbackOrigin) return null;
    const storyId = stripSlashes(trimmed.replace(/^\?path=\/(story|docs)\//, ""));
    if (!storyId) return null;
    const viewMode: StorybookViewMode = trimmed.includes("/docs/") ? "docs" : "story";
    return {
      origin: fallbackOrigin,
      storyId,
      viewMode,
      sourceUrl: `${fallbackOrigin}/index.html?path=/${viewMode}/${storyId}`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  const origin = storybookBaseFromUrl(url);
  const hashQuery = url.hash.startsWith("#") ? url.hash.slice(1).replace(/^\//, "") : "";
  const hashParams = new URLSearchParams(hashQuery.startsWith("?") ? hashQuery.slice(1) : hashQuery.includes("=") ? hashQuery : "");
  const idParam = url.searchParams.get("id") || hashParams.get("id");
  const pathParam = url.searchParams.get("path") || hashParams.get("path") || "";
  const viewFromQuery = url.searchParams.get("viewMode") || hashParams.get("viewMode");

  if (idParam) {
    const viewMode: StorybookViewMode =
      viewFromQuery === "docs" || pathParam.startsWith("/docs/") ? "docs" : "story";
    return { origin, storyId: stripSlashes(idParam), viewMode, sourceUrl: trimmed };
  }

  const pathMatch = pathParam.match(/^\/(story|docs)\/(.+)$/);
  if (pathMatch) {
    return {
      origin,
      storyId: stripSlashes(pathMatch[2]),
      viewMode: pathMatch[1] === "docs" ? "docs" : "story",
      sourceUrl: trimmed,
    };
  }

  return null;
}

export function storybookIframeSrc(
  origin: string,
  storyId: string,
  viewMode: StorybookViewMode,
): string {
  const url = new URL("iframe.html", `${origin}/`);
  url.searchParams.set("id", storyId);
  url.searchParams.set("viewMode", viewMode);
  url.searchParams.set("shortcuts", "false");
  url.searchParams.set("singleStory", "true");
  return url.toString();
}

export function storybookOpenUrl(
  origin: string,
  storyId: string,
  viewMode: StorybookViewMode,
): string {
  // index.html keeps the link on a real file. The docs worker sends extensionless
  // paths that miss an asset back to the docs app.
  return `${origin}/index.html?path=/${viewMode}/${storyId}`;
}
