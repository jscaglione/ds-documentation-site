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

  it("allows an approved editor and admin", () => {
    expect(proxyAccess({ role: "editor", approvalStatus: "approved" })).toEqual({ ok: true });
    expect(proxyAccess({ role: "admin", approvalStatus: "approved" })).toEqual({ ok: true });
  });

  it("rejects a pending editor before any Figma request", () => {
    expect(proxyAccess({ role: "editor", approvalStatus: "pending" })).toEqual({
      ok: false,
      status: 403,
      message: "Account pending administrator approval",
    });
  });

  it("rejects a rejected admin before any Figma request", () => {
    expect(proxyAccess({ role: "admin", approvalStatus: "rejected" })).toEqual({
      ok: false,
      status: 403,
      message: "Account access not approved",
    });
  });
});
