import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("account approval migration", () => {
  const sql = read("supabase/migrations/20261220000000_account_approval.sql");

  it("adds approval_status and backfills existing rows without approving later signups on re-run", () => {
    expect(sql).toMatch(/create type public\.approval_status as enum \('pending', 'approved', 'rejected'\)/);
    expect(sql).toMatch(/add column if not exists approval_status/);
    expect(sql).toMatch(/where approval_status is null/);
    expect(sql).toMatch(/alter column approval_status set default 'pending'/);
    expect(sql).toMatch(/approved_at/);
    expect(sql).toMatch(/approved_by/);
  });

  it("keeps first-user admin bootstrap approved and starts later signups as pending", () => {
    expect(sql).toMatch(/when first_account then 'admin'::public\.user_role/);
    expect(sql).toMatch(/when first_account then 'approved'::public\.approval_status/);
    expect(sql).toMatch(/else 'pending'::public\.approval_status/);
  });

  it("requires approval in can_edit, is_admin, and privileged policies", () => {
    expect(sql).toMatch(/select public\.auth_role\(\) = 'admin' and public\.is_approved\(\)/);
    expect(sql).toMatch(/select public\.auth_role\(\) in \('admin', 'editor'\) and public\.is_approved\(\)/);
    expect(sql).toMatch(/editors write doc state/);
    expect(sql).toMatch(/admins update site settings/);
    expect(sql).toMatch(/admins write credentials/);
    expect(sql).toMatch(/editors update components/);
    expect(sql).toMatch(/You cannot change your own approval status/);
    expect(sql).toMatch(/Cannot remove the last approved admin/);
  });

  it("leaves public documentation reads unchanged", () => {
    expect(sql).not.toMatch(/drop policy if exists "anyone reads doc state"/);
    expect(sql).not.toMatch(/drop policy if exists "anyone reads site settings"/);
    expect(sql).not.toMatch(/drop policy if exists "anyone reads published components"/);
  });
});

describe("privileged Edge Functions check approval", () => {
  it("loads approval_status in the shared caller helper", () => {
    const util = read("supabase/functions/_shared/util.ts");
    expect(util).toMatch(/approval_status/);
    expect(util).toMatch(/callerCanEdit/);
  });

  it("rejects pending callers from ai-generate, figma-import, figma-proxy, and admin-users", () => {
    expect(read("supabase/functions/ai-generate/index.ts")).toMatch(/privilegedAccess/);
    expect(read("supabase/functions/figma-import/index.ts")).toMatch(/privilegedAccess/);
    expect(read("supabase/functions/figma-proxy/index.ts")).toMatch(/proxyAccess/);
    const admin = read("supabase/functions/admin-users/index.ts");
    expect(admin).toMatch(/privilegedAccess\(caller, "admin"\)/);
    expect(admin).toMatch(/action === "approve"/);
    expect(admin).toMatch(/action === "reject"/);
    expect(admin).toMatch(/action === "list"/);
    expect(admin).toMatch(/Cannot remove the last approved admin/);
    expect(admin).toMatch(/You cannot reject your own account/);
  });
});
