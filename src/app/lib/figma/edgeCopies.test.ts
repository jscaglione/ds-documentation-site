import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("edge function copies", () => {
  it("keeps the Figma URL parser identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/parseFigmaUrl.ts")).toBe(
      read("src/app/lib/figma/parseFigmaUrl.ts"),
    );
  });

  it("keeps the Figma error mapper identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/figmaApiError.ts")).toBe(
      read("src/app/lib/figma/figmaApiError.ts"),
    );
  });
});
