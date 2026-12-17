import { describe, expect, it } from "vitest";
import {
  applyImportedProseEdit,
  buildDocComponentProseUpdate,
  canEditImportedProse,
  saveDocComponentProseTo,
  type DocComponentProseStore,
  type ImportedProse,
} from "./docComponentProse";

const saved: ImportedProse = {
  displayName: "Button 2",
  description: "Old overview",
  body: "Old notes",
};

describe("canEditImportedProse", () => {
  it("stays read-only for viewers even when edit mode is on", () => {
    expect(canEditImportedProse(true, false)).toBe(false);
    expect(canEditImportedProse(false, false)).toBe(false);
  });

  it("unlocks only when edit mode is on and the viewer can edit", () => {
    expect(canEditImportedProse(false, true)).toBe(false);
    expect(canEditImportedProse(true, true)).toBe(true);
  });
});

describe("applyImportedProseEdit", () => {
  it("persists a new title, overview, and usage notes together", () => {
    const draft: ImportedProse = {
      displayName: "  Icon Button  ",
      description: "  Press it.  ",
      body: "  Use for the primary action.  ",
    };
    const result = applyImportedProseEdit(saved, draft);
    expect(result.changed).toBe(true);
    expect(result.titleReverted).toBe(false);
    expect(result.prose).toEqual({
      displayName: "Icon Button",
      description: "Press it.",
      body: "Use for the primary action.",
    });
  });

  it("keeps the previous title when the draft title is blank", () => {
    const result = applyImportedProseEdit(saved, {
      displayName: "   ",
      description: "Press it.",
      body: saved.body,
    });
    expect(result.titleReverted).toBe(true);
    expect(result.changed).toBe(true);
    expect(result.prose.displayName).toBe("Button 2");
    expect(result.prose.description).toBe("Press it.");
  });

  it("does not report a change when the text only gains surrounding space", () => {
    const result = applyImportedProseEdit(saved, {
      displayName: " Button 2 ",
      description: " Old overview ",
      body: " Old notes ",
    });
    expect(result.changed).toBe(false);
    expect(result.titleReverted).toBe(false);
    expect(result.prose).toEqual(saved);
  });
});

describe("buildDocComponentProseUpdate", () => {
  it("updates display_name and content without clobbering other content or columns", () => {
    const update = buildDocComponentProseUpdate(
      {
        description: "Old overview",
        body: "Old notes",
        sourceNodeId: "1:2",
        meta: { keep: true },
      },
      {
        displayName: "Icon Button",
        description: "Press it.",
        body: "Use for the primary action.",
      },
    );
    expect(Object.keys(update).sort()).toEqual(["content", "display_name"]);
    expect(update.display_name).toBe("Icon Button");
    expect(update.content).toEqual({
      description: "Press it.",
      body: "Use for the primary action.",
      sourceNodeId: "1:2",
      meta: { keep: true },
    });
    expect(update).not.toHaveProperty("slug");
    expect(update).not.toHaveProperty("name");
    expect(update).not.toHaveProperty("props");
    expect(update).not.toHaveProperty("variants");
    expect(update).not.toHaveProperty("status");
  });

  it("starts from an empty object when content is missing or not an object", () => {
    expect(buildDocComponentProseUpdate(null, saved).content).toEqual({
      description: "Old overview",
      body: "Old notes",
    });
    expect(buildDocComponentProseUpdate(["nope"], saved).content).toEqual({
      description: "Old overview",
      body: "Old notes",
    });
  });

  it("refuses a blank title", () => {
    expect(() => buildDocComponentProseUpdate({}, { ...saved, displayName: "  " })).toThrow(/title/i);
  });
});

describe("saveDocComponentProseTo", () => {
  function store(existing: unknown): { store: DocComponentProseStore; writes: unknown[] } {
    const writes: unknown[] = [];
    return {
      writes,
      store: {
        readContent: async () => existing,
        writeUpdate: async (_id, update) => {
          writes.push(update);
        },
      },
    };
  }

  it("writes display_name and merged content, and leaves unrelated fields unread", async () => {
    const existing = {
      description: "Old overview",
      body: "Old notes",
      sourceNodeId: "1:2",
    };
    const { store: proseStore, writes } = store(existing);
    const update = await saveDocComponentProseTo(proseStore, "component-1", {
      displayName: "Icon Button",
      description: "Press it.",
      body: "Use for the primary action.",
    });
    expect(writes).toEqual([update]);
    expect(update).toEqual({
      display_name: "Icon Button",
      content: {
        description: "Press it.",
        body: "Use for the primary action.",
        sourceNodeId: "1:2",
      },
    });
  });

  it("does not read or write when the title is blank", async () => {
    let reads = 0;
    let writes = 0;
    const proseStore: DocComponentProseStore = {
      readContent: async () => {
        reads += 1;
        return { description: "Old", body: "Old" };
      },
      writeUpdate: async () => {
        writes += 1;
      },
    };
    await expect(saveDocComponentProseTo(proseStore, "component-1", {
      displayName: " ",
      description: "Press it.",
      body: "Notes",
    })).rejects.toThrow(/title/i);
    expect(reads).toBe(0);
    expect(writes).toBe(0);
  });
});
