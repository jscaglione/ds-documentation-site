import { describe, expect, it } from "vitest";
import { brandingPreviewScene, isBrandingPreviewRequest } from "./brandingPreview";

describe("branding preview hook", () => {
  it("allows localhost and ignores a public host", () => {
    expect(isBrandingPreviewRequest("?brandingPreview=1", "localhost", false)).toBe(true);
    expect(isBrandingPreviewRequest("?brandingPreview=1", "jamesscaglione.com", false)).toBe(false);
    expect(isBrandingPreviewRequest("?brandingPreview=1", "jamesscaglione.com", true)).toBe(true);
    expect(brandingPreviewScene("?brandingPreview=1&brandingPreviewScene=wide")).toBe("wide");
  });
});
