import { describe, expect, it } from "vitest";
import { figmaApiError, figmaErrorHeaders } from "./figmaApiError";

describe("figmaApiError", () => {
  it("passes a 429 through with Retry-After in the message", () => {
    expect(figmaApiError(429, "30", "file")).toEqual({
      status: 429,
      retryAfter: "30",
      message: "Figma rate limit reached. Retry after 30.",
    });
  });

  it("keeps an HTTP-date Retry-After value intact", () => {
    const date = "Wed, 21 Oct 2015 07:28:00 GMT";
    const mapped = figmaApiError(429, date, "token");
    expect(mapped?.status).toBe(429);
    expect(mapped?.retryAfter).toBe(date);
    expect(mapped?.message).toBe(`Figma rate limit reached. Retry after ${date}.`);
  });

  it("describes a 429 that arrived without Retry-After", () => {
    expect(figmaApiError(429, null)).toEqual({
      status: 429,
      retryAfter: null,
      message: "Figma rate limit reached. Wait before trying again.",
    });
    expect(figmaApiError(429, "   ")?.retryAfter).toBeNull();
  });

  it("keeps a zero wait, which is a real Retry-After value", () => {
    expect(figmaApiError(429, "0")?.retryAfter).toBe("0");
    expect(figmaApiError(429, "0")?.message).toContain("Retry after 0");
  });

  it("explains a 403 for a file and for a token test differently", () => {
    expect(figmaApiError(403, null, "file")?.message).toMatch(/denied access \(403\)/);
    expect(figmaApiError(403, "30", "file")?.retryAfter).toBeNull();
    expect(figmaApiError(403, null, "token")?.message).toMatch(/rejected this token \(403\)/);
  });

  it("explains a 404 for a missing file or account", () => {
    expect(figmaApiError(404, null, "file")?.message).toMatch(/file or node \(404\)/);
    expect(figmaApiError(404, null, "token")?.message).toMatch(/account \(404\)/);
  });

  it("leaves other statuses for the caller", () => {
    expect(figmaApiError(200, null)).toBeNull();
    expect(figmaApiError(401, null)).toBeNull();
    expect(figmaApiError(4290, "30")).toBeNull();
    expect(figmaApiError(500, null)).toBeNull();
    expect(figmaApiError(502, null)).toBeNull();
  });
});

describe("figmaErrorHeaders", () => {
  it("copies Retry-After and exposes it to browser callers", () => {
    expect(figmaErrorHeaders("30")).toEqual({
      "Retry-After": "30",
      "Access-Control-Expose-Headers": "Retry-After",
    });
  });

  it("sends no extra headers when Figma omitted Retry-After", () => {
    expect(figmaErrorHeaders(null)).toEqual({});
    expect(figmaErrorHeaders("")).toEqual({});
  });
});
