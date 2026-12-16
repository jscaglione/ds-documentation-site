import { describe, expect, it } from "vitest";
import { nextAvailableComponent, slugifyComponentName } from "./componentName";

describe("slugifyComponentName", () => {
  it.each([
    ["Button", "button"],
    ["  Primary Button  ", "primary-button"],
    ["Button / Icon", "button-icon"],
    ["Button!!!", "button"],
    ["Böutton", "boutton"],
    ["Button 2", "button-2"],
    ["---", "component"],
    ["", "component"],
    ["   ", "component"],
  ])("slugifies %j to %j", (name, slug) => {
    expect(slugifyComponentName(name)).toBe(slug);
  });
});

describe("nextAvailableComponent", () => {
  it("uses the plain name when nothing is taken", () => {
    expect(nextAvailableComponent("Button")).toEqual({
      name: "Button",
      displayName: "Button",
      slug: "button",
    });
  });

  it("trims the base name", () => {
    expect(nextAvailableComponent("  Button  ").displayName).toBe("Button");
    expect(nextAvailableComponent("  Button  ").slug).toBe("button");
  });

  it("suffixes the next number when the title is taken", () => {
    expect(nextAvailableComponent("Button", { displayNames: ["Button"] })).toEqual({
      name: "Button",
      displayName: "Button 2",
      slug: "button-2",
    });
  });

  it("treats an existing title as a collision regardless of case", () => {
    const next = nextAvailableComponent("Button", { displayNames: ["button"] });
    expect(next.displayName).toBe("Button 2");
    expect(next.slug).toBe("button-2");
  });

  it("keeps going past Button 2", () => {
    const next = nextAvailableComponent("Button", {
      displayNames: ["Button", "Button 2"],
    });
    expect(next).toEqual({
      name: "Button",
      displayName: "Button 3",
      slug: "button-3",
    });
  });

  it("fills a gap instead of appending past the highest number", () => {
    const next = nextAvailableComponent("Button", {
      displayNames: ["Button", "Button 3"],
      slugs: ["button", "button-3"],
    });
    expect(next.displayName).toBe("Button 2");
    expect(next.slug).toBe("button-2");
  });

  it("skips a number when only the slug is taken", () => {
    const next = nextAvailableComponent("Button", {
      displayNames: ["Button"],
      slugs: ["button", "button-2"],
    });
    expect(next).toEqual({
      name: "Button",
      displayName: "Button 3",
      slug: "button-3",
    });
  });

  it("skips a number when only the title is taken", () => {
    const next = nextAvailableComponent("Button", {
      displayNames: ["Button", "Button 2"],
      slugs: ["button"],
    });
    expect(next.displayName).toBe("Button 3");
    expect(next.slug).toBe("button-3");
  });

  it("does not treat a Figma name that already ends in a number as a suffix", () => {
    expect(nextAvailableComponent("Button 2")).toEqual({
      name: "Button 2",
      displayName: "Button 2",
      slug: "button-2",
    });
  });

  it("suffixes a name that already ends in a number when that page exists", () => {
    const next = nextAvailableComponent("Button 2", {
      displayNames: ["Button 2"],
      slugs: ["button-2"],
    });
    expect(next).toEqual({
      name: "Button 2",
      displayName: "Button 2 2",
      slug: "button-2-2",
    });
  });

  it("slugifies multi-word names and still numbers collisions", () => {
    const next = nextAvailableComponent("Primary Button", {
      slugs: ["primary-button"],
    });
    expect(next).toEqual({
      name: "Primary Button",
      displayName: "Primary Button 2",
      slug: "primary-button-2",
    });
  });

  it("falls back when the name has no letters", () => {
    expect(nextAvailableComponent("!!!")).toEqual({
      name: "!!!",
      displayName: "!!!",
      slug: "component",
    });
    expect(nextAvailableComponent("!!!", { slugs: ["component"] }).slug).toBe("component-2");
  });

  it("uses Component when the name is blank", () => {
    expect(nextAvailableComponent("   ")).toEqual({
      name: "Component",
      displayName: "Component",
      slug: "component",
    });
  });
});
