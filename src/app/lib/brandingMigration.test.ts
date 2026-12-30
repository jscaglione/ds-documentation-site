import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("branding storage migration", () => {
  const sql = read("supabase/migrations/20261230141327_branding_icon_uploads.sql");

  it("creates a public branding bucket with size and type limits", () => {
    expect(sql).toMatch(/'branding'/);
    expect(sql).toMatch(/true/);
    expect(sql).toMatch(/524288/);
    expect(sql).toMatch(/image\/png/);
    expect(sql).toMatch(/image\/jpeg/);
    expect(sql).toMatch(/image\/webp/);
    expect(sql).not.toMatch(/image\/svg/);
  });

  it("lets admins write and keeps listing off anonymous clients", () => {
    expect(sql).toMatch(/admins insert branding icon files/);
    expect(sql).toMatch(/admins update branding icon files/);
    expect(sql).toMatch(/admins delete branding icon files/);
    expect(sql).toMatch(/admins read branding icon files/);
    expect(sql).toMatch(/is_admin\(\)/);
    expect(sql).toMatch(/to authenticated/);
    expect(sql).not.toMatch(/to anon, authenticated/);
  });
});
