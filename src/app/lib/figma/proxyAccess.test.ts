import { describe, expect, it } from "vitest";
import { proxyAccess } from "./proxyAccess";

describe("proxyAccess", () => {
  it("rejects an anonymous caller before any Figma request", () => {
    expect(proxyAccess(null)).toEqual({
      ok: false,
      status: 401,
      message: "Sign in to use Figma.",
    });
  });

  it("rejects a signed-in viewer", () => {
    expect(proxyAccess({ role: "viewer" })).toEqual({
      ok: false,
      status: 403,
      message: "Only an editor or admin can call Figma.",
    });
  });

  it("allows an editor and an admin", () => {
    expect(proxyAccess({ role: "editor" })).toEqual({ ok: true });
    expect(proxyAccess({ role: "admin" })).toEqual({ ok: true });
  });
});
