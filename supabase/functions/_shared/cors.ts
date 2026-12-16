// Origins allowed to call figma-proxy and figma-import.
// Production is the docs site. Local dev is Vite's default dev port (5173)
// and preview port (4173), on localhost and 127.0.0.1.

export const FIGMA_CORS_ORIGINS = [
  "https://jamesscaglione.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
] as const;

export function isFigmaCorsFunction(functionUrl: string): boolean {
  let path: string;
  try {
    path = new URL(functionUrl).pathname.replace(/\/+$/, "");
  } catch {
    return false;
  }
  return path.endsWith("/figma-proxy") || path.endsWith("/figma-import");
}

/**
 * Origin to echo in Access-Control-Allow-Origin, or null when the header
 * should be omitted. Figma functions ignore env allowlists, including "*".
 * Other functions keep the previous ALLOWED_ORIGINS behavior.
 */
export function accessControlAllowOrigin(
  functionUrl: string,
  requestOrigin: string | null,
  envAllowedOrigins: readonly string[],
): string | null {
  if (isFigmaCorsFunction(functionUrl)) {
    if (!requestOrigin) return null;
    return (FIGMA_CORS_ORIGINS as readonly string[]).includes(requestOrigin)
      ? requestOrigin
      : null;
  }

  if (envAllowedOrigins.includes("*")) return "*";
  if (requestOrigin && envAllowedOrigins.includes(requestOrigin)) return requestOrigin;
  return envAllowedOrigins[0] ?? null;
}
