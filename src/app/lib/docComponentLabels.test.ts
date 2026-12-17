import { describe, expect, it } from "vitest";
import { forgetImportedProse, readDocComponentLabel, rememberDocComponentLabel } from "./docComponentLabels";

describe("doc component labels", () => {
  it("replaces the fallback as soon as a title is remembered", () => {
    rememberDocComponentLabel("button-2", "Icon Button");
    expect(readDocComponentLabel("button-2", "Button 2")).toBe("Icon Button");
  });

  it("ignores a blank title so the previous label stays", () => {
    rememberDocComponentLabel("icon-button", "Icon Button");
    rememberDocComponentLabel("icon-button", "   ");
    expect(readDocComponentLabel("icon-button", "Button 2")).toBe("Icon Button");
  });

  it("forgets a discarded title so the fallback shows again", () => {
    rememberDocComponentLabel("card-2", "Card 2");
    forgetImportedProse("card-2");
    expect(readDocComponentLabel("card-2", "Card")).toBe("Card");
  });
});
