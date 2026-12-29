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

  it("keeps the component name helper identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/componentName.ts")).toBe(
      read("src/app/lib/figma/componentName.ts"),
    );
  });

  it("keeps discovery mapping identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/discover.ts")).toBe(
      read("src/app/lib/figma/discover.ts"),
    );
  });

  it("keeps the import plan identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/importPlan.ts")).toBe(
      read("src/app/lib/figma/importPlan.ts"),
    );
  });

  it("keeps the discard plan identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/discardPlan.ts")).toBe(
      read("src/app/lib/figma/discardPlan.ts"),
    );
  });

  it("keeps resync diffing identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/resync.ts")).toBe(
      read("src/app/lib/figma/resync.ts"),
    );
  });

  it("keeps proxy access identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/proxyAccess.ts")).toBe(
      read("src/app/lib/figma/proxyAccess.ts"),
    );
  });

  it("keeps account approval helpers identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/accountApproval.ts")).toBe(
      read("src/app/lib/accountApproval.ts"),
    );
  });

  it("keeps style value extraction identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/styleValue.ts")).toBe(
      read("src/app/lib/figma/styleValue.ts"),
    );
  });

  it("keeps AI documentation generation helpers identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/aiGenerate.ts")).toBe(
      read("src/app/lib/aiGenerate.ts"),
    );
  });

  it("keeps embed preview export helpers identical inside supabase/functions", () => {
    expect(read("supabase/functions/_shared/embedPreview.ts")).toBe(
      read("src/app/lib/figma/embedPreview.ts"),
    );
  });
});
