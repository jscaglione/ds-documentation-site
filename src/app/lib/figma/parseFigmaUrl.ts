// Pure Figma URL parser. An identical copy lives at
// supabase/functions/_shared/parseFigmaUrl.ts because Edge Function deploys
// only bundle supabase/functions. Keep the two files the same.
// Branch links use the branch key as the REST file key — that is what the
// Figma API expects. Node ids are returned in API form (`1:2`), whether the
// URL wrote them as `1-2`, `1:2`, or percent-encoded.

export type FigmaUrlKind = "design" | "file" | "proto" | "board";

export interface ParsedFigmaUrl {
  kind: FigmaUrlKind;
  /** Key to send to the Figma REST API. The branch key when the URL is a branch. */
  fileKey: string;
  /** Parent file key. Equals `fileKey` when the URL is not a branch. */
  rootFileKey: string;
  /** Set when the path contains `/branch/:branchKey`. */
  branchKey: string | null;
  /** API node id (`1:2`), or null when the URL has no node-id. */
  nodeId: string | null;
}

const FIGMA_PAGE =
  /https?:\/\/(www\.)?figma\.com\/(design|file|proto|board)\//;

// File key stops at `/`, `?`, or `#`. An optional `/branch/:branchKey` is
// captured separately so a greedy key cannot swallow the branch segment.
const FILE_KEY =
  /figma\.com\/(design|file|proto|board)\/([^/?#]+)(?:\/branch\/([^/?#]+))?/;

/** Same acceptance check the import bar has always used. */
export function isFigmaUrl(url: string): boolean {
  return FIGMA_PAGE.test(url);
}

export function parseFigmaUrl(input: string): ParsedFigmaUrl | null {
  const raw = input.trim();
  if (!raw) return null;

  const match = raw.match(FILE_KEY);
  if (!match) return null;

  const kind = match[1] as FigmaUrlKind;
  const rootFileKey = match[2];
  const branchKey = match[3] ?? null;

  return {
    kind,
    rootFileKey,
    branchKey,
    fileKey: branchKey ?? rootFileKey,
    nodeId: nodeIdFromUrl(raw),
  };
}

/** File key for the Figma REST API, or null when the URL is not a Figma file link. */
export function figmaFileKey(url: string): string | null {
  return parseFigmaUrl(url)?.fileKey ?? null;
}

/** API node id from a Figma URL, or null. */
export function figmaNodeId(url: string): string | null {
  return parseFigmaUrl(url)?.nodeId ?? null;
}

function nodeIdFromUrl(url: string): string | null {
  const match = url.match(/node-id=([^&#]+)/);
  if (!match?.[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).replace(/-/g, ":");
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}
