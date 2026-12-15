import { describe, expect, it } from "vitest";
import { figmaFileKey, figmaNodeId, isFigmaUrl, parseFigmaUrl } from "./parseFigmaUrl";

const FILE = "HvCqncYEe3wp68w8St0mCt";
const BRANCH = "BrAnChKey012345678901";

describe("isFigmaUrl", () => {
  it.each([
    ["design", `https://www.figma.com/design/${FILE}/Name`],
    ["file", `https://figma.com/file/${FILE}/Name`],
    ["proto", `http://www.figma.com/proto/${FILE}/Name`],
    ["board", `https://www.figma.com/board/${FILE}/Board-Name`],
    ["branch", `https://www.figma.com/design/${FILE}/branch/${BRANCH}/Name`],
    ["embedded in text", `see https://www.figma.com/design/${FILE}/Name please`],
  ])("accepts a %s URL", (_label, url) => {
    expect(isFigmaUrl(url)).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
    ["other host", `https://example.com/design/${FILE}/Name`],
    ["notfigma", `https://notfigma.com/design/${FILE}/Name`],
    ["community", `https://www.figma.com/community/file/${FILE}/Name`],
    ["slides", `https://www.figma.com/slides/${FILE}/Name`],
    ["make", `https://www.figma.com/make/${FILE}/Name`],
    ["missing slash after kind", `https://www.figma.com/design`],
    ["protocol-less", `figma.com/design/${FILE}/Name`],
    ["uppercase host", `https://www.Figma.com/design/${FILE}/Name`],
    ["uppercase kind", `https://www.figma.com/Design/${FILE}/Name`],
  ])("rejects %s", (_label, url) => {
    expect(isFigmaUrl(url)).toBe(false);
  });
});

describe("parseFigmaUrl file kinds", () => {
  it.each([
    ["design", "https", "www.figma.com", "design"],
    ["file", "https", "figma.com", "file"],
    ["proto", "http", "www.figma.com", "proto"],
    ["board", "https", "www.figma.com", "board"],
  ] as const)("parses a %s URL", (_label, protocol, host, kind) => {
    const url = `${protocol}://${host}/${kind}/${FILE}/My-Button-Name`;
    expect(parseFigmaUrl(url)).toEqual({
      kind,
      fileKey: FILE,
      rootFileKey: FILE,
      branchKey: null,
      nodeId: null,
    });
  });

  it("keeps hyphens in the file name out of the file key", () => {
    const parsed = parseFigmaUrl(
      `https://www.figma.com/design/${FILE}/My-Button-Name?node-id=1-2`,
    );
    expect(parsed?.fileKey).toBe(FILE);
    expect(parsed?.nodeId).toBe("1:2");
  });

  it("trims surrounding whitespace before parsing", () => {
    expect(figmaFileKey(`  https://www.figma.com/file/${FILE}/Name  `)).toBe(FILE);
  });

  it("still reads a protocol-less link, which the import bar itself rejects", () => {
    expect(isFigmaUrl(`figma.com/design/${FILE}/Name`)).toBe(false);
    expect(figmaFileKey(`figma.com/design/${FILE}/Name`)).toBe(FILE);
  });

  it("returns null when there is no file key", () => {
    expect(parseFigmaUrl("https://www.figma.com/design/")).toBeNull();
    expect(parseFigmaUrl("")).toBeNull();
    expect(parseFigmaUrl("   ")).toBeNull();
    expect(figmaFileKey("https://example.com/design/nope")).toBeNull();
  });
});

describe("branch URLs", () => {
  it.each(["design", "file", "proto", "board"] as const)(
    "uses the branch key as the API file key for /%s/",
    kind => {
      const url = `https://www.figma.com/${kind}/${FILE}/branch/${BRANCH}/My-Button`;
      expect(parseFigmaUrl(url)).toEqual({
        kind,
        fileKey: BRANCH,
        rootFileKey: FILE,
        branchKey: BRANCH,
        nodeId: null,
      });
    },
  );

  it("keeps the branch key when a node-id and a hyphenated name are present", () => {
    const url = `https://www.figma.com/design/${FILE}/branch/${BRANCH}/My-Button-Name?node-id=10-20&t=abc`;
    const parsed = parseFigmaUrl(url);
    expect(parsed?.fileKey).toBe(BRANCH);
    expect(parsed?.rootFileKey).toBe(FILE);
    expect(parsed?.nodeId).toBe("10:20");
  });

  it("does not treat a bare /branch/ segment as a branch key", () => {
    const parsed = parseFigmaUrl(`https://www.figma.com/design/${FILE}/branch/`);
    expect(parsed?.fileKey).toBe(FILE);
    expect(parsed?.branchKey).toBeNull();
  });

  it("does not treat a file named branch as a branch URL", () => {
    const parsed = parseFigmaUrl(`https://www.figma.com/design/${FILE}/branch`);
    expect(parsed?.fileKey).toBe(FILE);
    expect(parsed?.branchKey).toBeNull();
  });
});

describe("node-id", () => {
  const base = `https://www.figma.com/design/${FILE}/Name`;

  it.each([
    ["dashes", "1-2", "1:2"],
    ["already colons", "1:2", "1:2"],
    ["encoded colon", "1%3A2", "1:2"],
    ["encoded hyphen", "1%2D2", "1:2"],
    ["longer dashed id", "12-34-56", "12:34:56"],
    ["instance id", "I802%3A146%3B1%3A148", "I802:146;1:148"],
    ["mixed encoding", "1%3A2%3B3-4", "1:2;3:4"],
  ])("reads a %s node-id (%s → %s)", (_label, raw, expected) => {
    expect(figmaNodeId(`${base}?node-id=${raw}`)).toBe(expected);
  });

  it("reads node-id when it is not the first query parameter", () => {
    expect(figmaNodeId(`${base}?mode=dev&node-id=8-8&t=abc`)).toBe("8:8");
  });

  it("reads a node-id that was placed in the hash", () => {
    expect(figmaNodeId(`${base}#node-id=4-5`)).toBe("4:5");
  });

  it("uses the first node-id when the query repeats it", () => {
    expect(figmaNodeId(`${base}?node-id=1-2&node-id=9-9`)).toBe("1:2");
  });

  it("returns null when node-id is missing, empty, or badly encoded", () => {
    expect(figmaNodeId(base)).toBeNull();
    expect(figmaNodeId(`${base}?node-id=`)).toBeNull();
    expect(figmaNodeId(`${base}?node-id=%`)).toBeNull();
    expect(figmaNodeId(`${base}?node-id=%E0%A4%A`)).toBeNull();
  });

  it("still returns the file key when the node-id cannot be decoded", () => {
    const parsed = parseFigmaUrl(`${base}?node-id=%`);
    expect(parsed?.fileKey).toBe(FILE);
    expect(parsed?.nodeId).toBeNull();
  });
});
