import { describe, expect, it } from "vitest";
import {
  FIGMA_CORS_ORIGINS,
  accessControlAllowOrigin,
  isFigmaCorsFunction,
} from "../../../../supabase/functions/_shared/cors";

const PROXY = "https://njturfthmymbqiwrqgut.supabase.co/functions/v1/figma-proxy";
const IMPORT = "https://njturfthmymbqiwrqgut.supabase.co/functions/v1/figma-import";
const AI = "https://njturfthmymbqiwrqgut.supabase.co/functions/v1/ai-generate";

describe("figma CORS origins", () => {
  it("allows the production site and the Vite dev and preview ports", () => {
    expect(FIGMA_CORS_ORIGINS).toEqual([
      "https://jamesscaglione.com",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173",
    ]);
    expect(FIGMA_CORS_ORIGINS).not.toContain("*");
  });

  it("recognizes only the figma function paths", () => {
    expect(isFigmaCorsFunction(PROXY)).toBe(true);
    expect(isFigmaCorsFunction(`${PROXY}/`)).toBe(true);
    expect(isFigmaCorsFunction(IMPORT)).toBe(true);
    expect(isFigmaCorsFunction(AI)).toBe(false);
    expect(isFigmaCorsFunction("https://example.com/functions/v1/figma-proxy-extra")).toBe(false);
    expect(isFigmaCorsFunction("not a url")).toBe(false);
  });

  it("echoes an allowed origin and omits every other one, including wildcard", () => {
    for (const origin of FIGMA_CORS_ORIGINS) {
      expect(accessControlAllowOrigin(PROXY, origin, ["*"])).toBe(origin);
      expect(accessControlAllowOrigin(IMPORT, origin, ["*"])).toBe(origin);
    }

    const refused = [
      null,
      "",
      "*",
      "https://jamesscaglione.com.evil.example",
      "https://www.jamesscaglione.com",
      "http://jamesscaglione.com",
      "https://jamesscaglione.com:443",
      "http://localhost:3000",
      "http://localhost:5174",
      "https://evil.example",
    ];
    for (const origin of refused) {
      expect(accessControlAllowOrigin(PROXY, origin, ["*"])).toBeNull();
      expect(accessControlAllowOrigin(IMPORT, origin, ["*"])).toBeNull();
    }
  });

  it("leaves other functions on the env allowlist", () => {
    expect(accessControlAllowOrigin(AI, "https://jamesscaglione.com", ["*"])).toBe("*");
    expect(accessControlAllowOrigin(AI, "https://jamesscaglione.com", ["https://jamesscaglione.com"])).toBe(
      "https://jamesscaglione.com",
    );
    expect(accessControlAllowOrigin(AI, "https://evil.example", ["https://jamesscaglione.com"])).toBe(
      "https://jamesscaglione.com",
    );
  });
});
