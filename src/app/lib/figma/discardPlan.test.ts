import { describe, expect, it } from "vitest";
import { planDiscard } from "./discardPlan";

describe("planDiscard", () => {
  it("deletes only drafts and the storage files that belong to them", () => {
    const plan = planDiscard({
      components: [
        { id: "draft-1", status: "draft" },
        { id: "live-1", status: "published" },
        { id: "draft-1", status: "draft" },
      ],
      tokens: [
        { id: "token-draft", status: "draft" },
        { id: "token-live", status: "published" },
      ],
      assets: [
        { componentId: "draft-1", storagePath: "draft-1/1-2.png" },
        { componentId: "draft-1", storagePath: " draft-1/1-2.png " },
        { componentId: "live-1", storagePath: "live-1/9-9.png" },
        { componentId: "missing", storagePath: "missing/1.png" },
      ],
    });

    expect(plan.componentIds).toEqual(["draft-1"]);
    expect(plan.tokenIds).toEqual(["token-draft"]);
    expect(plan.storagePaths).toEqual(["draft-1/1-2.png"]);
    expect(plan.skippedPublishedIds).toEqual(["live-1", "token-live"]);
  });

  it("returns an empty plan when every row is published", () => {
    expect(planDiscard({
      components: [{ id: "live", status: "published" }],
      tokens: [{ id: "token", status: "published" }],
      assets: [{ componentId: "live", storagePath: "live/a.png" }],
    })).toEqual({
      componentIds: [],
      tokenIds: [],
      storagePaths: [],
      skippedPublishedIds: ["live", "token"],
    });
  });

  it("ignores blank ids and blank storage paths", () => {
    expect(planDiscard({
      components: [{ id: "", status: "draft" }, { id: "c1", status: "draft" }],
      assets: [{ componentId: "c1", storagePath: "   " }],
    }).storagePaths).toEqual([]);
  });
});
