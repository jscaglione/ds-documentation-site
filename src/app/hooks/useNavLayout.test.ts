import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { navLayoutFromWidth, readNavLayout } from "./useNavLayout";

type MediaListener = () => void;

function installViewport(options: {
  innerWidth: number;
  clientWidth?: number;
  matchMediaLayout?: "drawer" | "rail" | "full";
}) {
  const clientWidth = options.clientWidth ?? options.innerWidth;
  const matchMediaLayout = options.matchMediaLayout;
  const media = {
    matches: false,
    media: "",
    addEventListener: (_event: string, _listener: MediaListener) => {},
    removeEventListener: (_event: string, _listener: MediaListener) => {},
  };

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      innerWidth: options.innerWidth,
      matchMedia: (query: string) => {
        const next = { ...media, media: query, matches: false };
        if (matchMediaLayout === "drawer") next.matches = query.includes("max-width: 767px");
        else if (matchMediaLayout === "rail") next.matches = query.includes("max-width: 1023px") && !query.includes("max-width: 767px");
        else if (matchMediaLayout === "full") next.matches = false;
        else if (query.includes("max-width: 767px")) next.matches = clientWidth <= 767;
        else if (query.includes("max-width: 1023px")) next.matches = clientWidth <= 1023;
        return next;
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      visualViewport: null,
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { documentElement: { clientWidth } },
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

describe("navLayoutFromWidth", () => {
  it("uses a drawer on phones, a rail on tablets, and a full sidebar on desktop", () => {
    expect(navLayoutFromWidth(390)).toBe("drawer");
    expect(navLayoutFromWidth(767)).toBe("drawer");
    expect(navLayoutFromWidth(768)).toBe("rail");
    expect(navLayoutFromWidth(1023)).toBe("rail");
    expect(navLayoutFromWidth(1024)).toBe("full");
    expect(navLayoutFromWidth(1280)).toBe("full");
  });
});

describe("readNavLayout", () => {
  it("returns a drawer when the CSS viewport is phone-sized", () => {
    installViewport({ innerWidth: 390, clientWidth: 390 });
    expect(readNavLayout()).toBe("drawer");
  });

  it("keeps the drawer when matchMedia still reports a desktop viewport", () => {
    installViewport({ innerWidth: 390, clientWidth: 390, matchMediaLayout: "full" });
    expect(readNavLayout()).toBe("drawer");
  });

  it("keeps the drawer when innerWidth is stale but the document is phone-sized", () => {
    installViewport({ innerWidth: 1280, clientWidth: 390, matchMediaLayout: "full" });
    expect(readNavLayout()).toBe("drawer");
  });

  it("returns a rail on tablet widths and a full sidebar on desktop", () => {
    installViewport({ innerWidth: 768, clientWidth: 768 });
    expect(readNavLayout()).toBe("rail");
    installViewport({ innerWidth: 1280, clientWidth: 1280 });
    expect(readNavLayout()).toBe("full");
  });
});

describe("phone sidebar CSS fallback", () => {
  it("hides the closed docs sidebar below the tablet breakpoint", () => {
    const css = readFileSync(new URL("../../styles/theme.css", import.meta.url), "utf8");
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain("aside.docs-sidebar:not([data-open=\"true\"])");
    expect(css).toContain("transform: translateX(-100%) !important");
    expect(css).toContain(".docs-nav-rail");
  });
});
