import { describe, expect, it } from "vitest";
import {
  collectNodeSummaries,
  componentApplyUpdate,
  diffComponent,
  diffToken,
  tokenApplyUpdate,
  type StoredComponentSync,
  type StoredTokenSync,
} from "./resync";

const stored: StoredComponentSync = {
  id: "c1",
  nodeId: "1:2",
  displayName: "Button 2",
  content: { description: "Jim's edited overview", body: "Do not replace this." },
  snapshot: {
    name: "Button",
    description: "Press me",
    variantProps: [{ name: "Size", type: "VARIANT", defaultValue: "Medium", options: ["Small", "Medium"] }],
    width: 120,
    height: 40,
    imageHash: "aaa",
  },
};

describe("diffComponent", () => {
  it("flags a missing node and does not invent a delete", () => {
    const diff = diffComponent(stored, null);
    expect(diff.syncStatus).toBe("removed");
    expect(diff.changes).toEqual([]);
    expect(diff.displayName).toBe("Button 2");
  });

  it("shows a description change but marks it as not applied to prose", () => {
    const diff = diffComponent(stored, {
      nodeId: "1:2",
      name: "Button",
      description: "New Figma copy",
      variantProps: stored.snapshot.variantProps,
      width: 120,
      height: 40,
      imageHash: "aaa",
    });
    expect(diff.syncStatus).toBe("changes");
    expect(diff.changes).toEqual([
      { field: "description", before: "Press me", after: "New Figma copy", applies: false },
    ]);
  });

  it("leaves content, slug, and publish status out of the apply update", () => {
    const live = {
      nodeId: "1:2",
      name: "Button renamed",
      description: "New Figma copy",
      variantProps: [{ name: "Size", type: "VARIANT", defaultValue: "Large", options: ["Large"] }],
      width: 140,
      height: 44,
      imageHash: "bbb",
    };
    const { update } = componentApplyUpdate(stored, live, [
      "name",
      "description",
      "variantProps",
      "dimensions",
      "thumbnail",
      "content",
      "status",
      "display_name",
    ]);
    expect(update).not.toHaveProperty("content");
    expect(update).not.toHaveProperty("status");
    expect(update).not.toHaveProperty("display_name");
    expect(update).not.toHaveProperty("slug");
    expect(update.name).toBe("Button renamed");
    expect(update.props).toEqual(live.variantProps);
    expect(stored.content).toEqual({ description: "Jim's edited overview", body: "Do not replace this." });
    expect((update.figma_snapshot as { description: string }).description).toBe("New Figma copy");
  });
});

describe("diffToken", () => {
  const token: StoredTokenSync = {
    id: "t1",
    name: "Primary",
    tokenType: "color",
    value: { figmaNodeId: "2:1", description: "Brand" },
    snapshot: { description: "Brand", tokenType: "color" },
  };

  it("diffs the value and flags a style that disappeared", () => {
    expect(diffToken(token, null).syncStatus).toBe("removed");
    const diff = diffToken(token, {
      nodeId: "2:1",
      description: "Brand v2",
      tokenType: "color",
      value: { figmaNodeId: "2:1", description: "Brand v2" },
    });
    expect(diff.syncStatus).toBe("changes");
    expect(diff.changes[0]).toMatchObject({ field: "value", before: "Brand", after: "Brand v2", applies: true });
  });

  it("flags a missing paint or type value and writes it without touching page text", () => {
    const draft = {
      ...token,
      tokenType: "typography",
      value: { figmaNodeId: "2:42", description: "" },
      snapshot: { description: "", tokenType: "typography" },
    };
    const live = {
      nodeId: "2:42",
      description: "",
      tokenType: "typography",
      value: {
        figmaNodeId: "2:42",
        description: "",
        fontFamily: "Plus Jakarta Sans",
        fontSize: 16,
        fontWeight: 400,
        lineHeight: "24px",
      },
    };
    const diff = diffToken(draft, live);
    expect(diff.syncStatus).toBe("changes");
    expect(diff.changes[0]).toMatchObject({
      field: "value",
      before: "No value",
      after: "Plus Jakarta Sans · 16px · 400 · 24px",
      applies: true,
    });
    const update = tokenApplyUpdate(draft, live, ["value", "content", "status"]);
    expect(update).not.toHaveProperty("content");
    expect(update).not.toHaveProperty("status");
    expect(update.value).toEqual(live.value);
  });

  it("updates the token value and not its publish status", () => {
    const update = tokenApplyUpdate(
      token,
      {
        nodeId: "2:1",
        description: "Brand v2",
        tokenType: "effect",
        value: { figmaNodeId: "2:1", description: "Brand v2" },
      },
      ["value", "tokenType", "status"],
    );
    expect(update).not.toHaveProperty("status");
    expect(update.value).toEqual({ figmaNodeId: "2:1", description: "Brand v2" });
    expect(update.token_type).toBe("effect");
  });
});

describe("collectNodeSummaries", () => {
  it("stops on 429 and does not treat the remaining ids as removed", async () => {
    const calls: string[] = [];
    const ids = Array.from({ length: 21 }, (_, index) => `1:${index + 1}`);
    const fetchImpl: typeof fetch = async input => {
      const url = String(input);
      calls.push(url);
      if (calls.length === 1) {
        const nodes: Record<string, unknown> = {};
        for (let index = 1; index <= 20; index += 1) {
          nodes[`1:${index}`] = { document: { id: `1:${index}`, name: `Icon ${index}`, type: "COMPONENT" } };
        }
        return new Response(JSON.stringify({ nodes }), { status: 200 });
      }
      return new Response("slow", { status: 429, headers: { "Retry-After": "4" } });
    };

    const result = await collectNodeSummaries("FileKey123", ids, "token", fetchImpl);
    expect(calls).toHaveLength(2);
    expect(result.nodes).toHaveLength(20);
    expect(result.missingNodeIds).toEqual([]);
    expect(result.rateLimited).toEqual({
      retryAfter: "4",
      remainingNodeIds: ["1:21"],
    });
  });
});
