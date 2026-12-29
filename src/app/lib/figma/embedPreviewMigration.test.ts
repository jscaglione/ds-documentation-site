import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("figma embed preview storage migration", () => {
  const sql = read("supabase/migrations/20261221000000_figma_embed_previews.sql");

  it("lets visitors read only the embeds/ prefix in the private bucket", () => {
    expect(sql).toMatch(/anyone reads figma embed preview files/);
    expect(sql).toMatch(/bucket_id = 'figma-assets'/);
    expect(sql).toMatch(/name like 'embeds\/%'/);
    expect(sql).toMatch(/to anon, authenticated/);
    expect(sql).not.toMatch(/drop policy if exists "anyone reads published figma asset files"/);
  });

  it("keeps preview export on figma-proxy behind the existing editor check", () => {
    const proxy = read("supabase/functions/figma-proxy/index.ts");
    expect(proxy).toMatch(/action: "node" \| "me" \| "preview"/);
    expect(proxy).toMatch(/proxyAccess/);
    expect(proxy).toMatch(/cacheEmbedPreviews/);
    expect(proxy).toMatch(/figma-assets/);
  });
});
