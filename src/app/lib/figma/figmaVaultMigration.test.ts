import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("figma token vault migration", () => {
  const sql = read("supabase/migrations/20261216040000_figma_token_vault.sql");
  const grants = sql.split("\n").filter(line => /^\s*grant\s/i.test(line));

  it("copies the figma token into Vault and stores an empty secret", () => {
    expect(sql).toMatch(/vault\.create_secret\(\s*existing,\s*'figma_access_token'/);
    expect(sql).toMatch(/vault\.update_secret\(/);
    expect(sql).toMatch(/where service = 'figma'/);
    expect(sql).toMatch(/set secret = ''/);
    expect(sql).toMatch(/check \(service <> 'figma' or secret = ''\)/);
    expect(sql).not.toMatch(/figd_/);
  });

  it("lets only service_role read the secret", () => {
    expect(sql).toMatch(
      /revoke all on function public\.get_service_secret\(text\) from public, anon, authenticated;/,
    );
    expect(grants).toContain(
      "grant execute on function public.get_service_secret(text) to service_role;",
    );
    expect(grants.some(line => /get_service_secret/.test(line) && /anon|authenticated/.test(line))).toBe(false);
  });

  it("does not grant vault to anon or authenticated", () => {
    expect(sql).toMatch(/revoke all on schema vault from public, anon, authenticated;/);
    expect(sql).toMatch(/revoke all on all tables in schema vault from public, anon, authenticated;/);
    expect(sql).toMatch(/revoke all on all functions in schema vault from public, anon, authenticated;/);
    expect(grants.some(line => /schema vault|vault\./.test(line) && /anon|authenticated/.test(line))).toBe(false);
  });

  it("keeps verify_jwt true on both figma functions", () => {
    const toml = read("supabase/config.toml");
    const blocks = toml.split(/^\[functions\./m).slice(1);
    for (const name of ["figma-proxy", "figma-import"]) {
      const block = blocks.find(entry => entry.startsWith(`${name}]`));
      expect(block, name).toBeTruthy();
      expect(block).toMatch(/verify_jwt\s*=\s*true/);
      expect(block).not.toMatch(/verify_jwt\s*=\s*false/);
    }
  });
});
