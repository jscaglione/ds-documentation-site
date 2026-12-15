// Maps Figma HTTP failures the proxy should pass through unchanged.
// An identical copy lives at supabase/functions/_shared/figmaApiError.ts
// because Edge Function deploys only bundle supabase/functions. Keep the two
// files the same. 429 is never retried here — the caller waits and tries again.

export type FigmaErrorTarget = "file" | "token";

export interface FigmaApiError {
  status: 429 | 403 | 404;
  message: string;
  /** Raw Retry-After value, when Figma sent one. */
  retryAfter: string | null;
}

export function figmaApiError(
  status: number,
  retryAfter: string | null,
  target: FigmaErrorTarget = "file",
): FigmaApiError | null {
  if (status === 429) {
    const wait = retryAfter?.trim() || null;
    return {
      status: 429,
      retryAfter: wait,
      message: wait
        ? `Figma rate limit reached. Retry after ${wait}.`
        : "Figma rate limit reached. Wait before trying again.",
    };
  }

  if (status === 403) {
    return {
      status: 403,
      retryAfter: null,
      message: target === "token"
        ? "Figma rejected this token (403). It may be invalid or revoked."
        : "Figma denied access (403). The token may be invalid or expired, or it may not have access to this file.",
    };
  }

  if (status === 404) {
    return {
      status: 404,
      retryAfter: null,
      message: target === "token"
        ? "Figma could not find this account (404)."
        : "Figma could not find that file or node (404). Check the link, and that the file is shared with the token.",
    };
  }

  return null;
}

/** Response headers for a translated Figma error. Exposes Retry-After to browser callers. */
export function figmaErrorHeaders(retryAfter: string | null): Record<string, string> {
  if (!retryAfter) return {};
  return {
    "Retry-After": retryAfter,
    "Access-Control-Expose-Headers": "Retry-After",
  };
}
