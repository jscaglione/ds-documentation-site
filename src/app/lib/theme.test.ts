import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  THEME_STORAGE_KEY,
  applyTheme,
  colorSchemeContent,
  parseThemeChoice,
  readThemeChoice,
  resolveTheme,
  writeThemeChoice,
  type ThemeStorage,
} from "./theme";

function memoryStorage(initial: Record<string, string> = {}): ThemeStorage & { snapshot(): Record<string, string> } {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
    snapshot: () => ({ ...data }),
  };
}

describe("theme resolution", () => {
  it("defaults a missing or unknown value to system", () => {
    expect(parseThemeChoice(null)).toBe("system");
    expect(parseThemeChoice(undefined)).toBe("system");
    expect(parseThemeChoice("")).toBe("system");
    expect(parseThemeChoice("sepia")).toBe("system");
    expect(parseThemeChoice("Light")).toBe("system");
  });

  it("follows the OS only while the choice is system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("theme persistence", () => {
  it("stores an explicit choice and clears it when returning to system", () => {
    const storage = memoryStorage();
    writeThemeChoice(storage, "dark");
    expect(storage.snapshot()).toEqual({ [THEME_STORAGE_KEY]: "dark" });
    expect(readThemeChoice(storage)).toBe("dark");

    writeThemeChoice(storage, "light");
    expect(readThemeChoice(storage)).toBe("light");

    writeThemeChoice(storage, "system");
    expect(storage.snapshot()).toEqual({});
    expect(readThemeChoice(storage)).toBe("system");
  });

  it("ignores a storage read or write that throws", () => {
    const broken: ThemeStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readThemeChoice(broken)).toBe("system");
    expect(() => writeThemeChoice(broken, "dark")).not.toThrow();
    expect(() => writeThemeChoice(broken, "system")).not.toThrow();
  });
});

describe("theme toggle", () => {
  function harness() {
    const attrs: Record<string, string> = {};
    const meta: Record<string, string> = {};
    return {
      attrs,
      meta,
      apply: (choice: "light" | "dark" | "system") =>
        applyTheme(
          {
            documentElement: {
              setAttribute: (name, value) => {
                attrs[name] = value;
              },
            },
            colorSchemeMeta: {
              setAttribute: (name, value) => {
                meta[name] = value;
              },
            },
          },
          choice,
        ),
    };
  }

  it("pins light or dark and lets system follow the OS", () => {
    const theme = harness();
    theme.apply("dark");
    expect(theme.attrs["data-theme"]).toBe("dark");
    expect(theme.meta.content).toBe("dark");
    expect(colorSchemeContent("dark")).toBe("dark");

    theme.apply("light");
    expect(theme.attrs["data-theme"]).toBe("light");
    expect(theme.meta.content).toBe("light");

    theme.apply("system");
    expect(theme.attrs["data-theme"]).toBe("system");
    expect(theme.meta.content).toBe("light dark");
  });

  it("still sets data-theme when the color-scheme meta is missing", () => {
    const attrs: Record<string, string> = {};
    applyTheme(
      {
        documentElement: {
          setAttribute: (name, value) => {
            attrs[name] = value;
          },
        },
        colorSchemeMeta: null,
      },
      "light",
    );
    expect(attrs["data-theme"]).toBe("light");
  });
});

function lin(channel: number) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string) {
  const value = hex.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string) {
  const lighter = Math.max(luminance(a), luminance(b));
  const darker = Math.min(luminance(a), luminance(b));
  return (lighter + 0.05) / (darker + 0.05);
}

function tokenMap(css: string) {
  const map = new Map<string, string>();
  for (const match of css.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6}|rgba\([^)]+\))\s*;/g)) {
    map.set(match[1], match[2]);
  }
  return map;
}

function hexChannels(hex: string) {
  const value = hex.replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

/** Opaque hex, or an rgba hairline composited onto the surface behind it. */
function flatten(color: string, against: string) {
  if (color.startsWith("#")) return color.toUpperCase();
  const match = color.match(/rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/);
  if (!match) throw new Error(`unparsed color ${color}`);
  const alpha = Number(match[4]);
  const ink = [Number(match[1]), Number(match[2]), Number(match[3])];
  const bg = hexChannels(against);
  const mixed = ink.map((channel, index) => Math.round(channel * alpha + bg[index] * (1 - alpha)));
  return `#${mixed.map(channel => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

describe("theme contrast", () => {
  const css = readFileSync(new URL("../../styles/theme.css", import.meta.url), "utf8");
  const colors = tokenMap(css);

  function resolved(token: string, against?: string) {
    const raw = colors.get(token);
    expect(raw, token).toBeTruthy();
    return flatten(raw!, against ?? "#000000");
  }

  function pair(name: string, fg: string, bg: string, minimum: number) {
    const background = resolved(bg);
    const foreground = resolved(fg, background);
    const ratio = contrast(foreground, background);
    expect(ratio, `${name}: ${fg} ${foreground} on ${bg} ${background} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(minimum);
  }

  function hairline(name: string, fg: string, bg: string) {
    const background = resolved(bg);
    const foreground = resolved(fg, background);
    const ratio = contrast(foreground, background);
    expect(ratio, `${name}: ${fg} ${foreground} on ${bg} ${background} = ${ratio.toFixed(2)}`).toBeGreaterThan(1.05);
    expect(ratio, `${name} stays a hairline`).toBeLessThan(1.4);
  }

  const surfaces = [
    "background",
    "card",
    "popover",
    "muted",
    "secondary",
    "sidebar",
    "sidebar-accent",
    "topbar",
    "input-background",
    "input-background-card",
    "input-background-topbar",
    "input-background-sidebar",
  ] as const;

  it("meets WCAG AA for text and UI tokens in light and dark", () => {
    for (const mode of ["light", "dark"] as const) {
      const tone = (name: string) => `--ds-color-${name}-${mode}`;
      for (const surface of surfaces) {
        pair(`${mode} foreground/${surface}`, tone("foreground"), tone(surface), 4.5);
        pair(`${mode} muted-foreground/${surface}`, tone("muted-foreground"), tone(surface), 4.5);
        pair(`${mode} primary/${surface}`, tone("primary"), tone(surface), 4.5);
        pair(`${mode} destructive/${surface}`, tone("destructive"), tone(surface), 4.5);
        hairline(`${mode} border/${surface}`, tone("border"), tone(surface));
        pair(`${mode} ring/${surface}`, tone("ring"), tone(surface), 3);
      }
      pair(`${mode} primary button`, tone("primary-foreground"), tone("primary"), 4.5);
      pair(`${mode} primary hover`, tone("primary-foreground"), tone("primary-hover"), 4.5);
      pair(`${mode} disabled button`, tone("primary-foreground"), tone("muted-foreground"), 4.5);
      pair(`${mode} destructive button`, tone("destructive-foreground"), tone("destructive"), 4.5);
      pair(`${mode} destructive hover`, tone("destructive-foreground"), tone("destructive-hover"), 4.5);
      pair(`${mode} secondary`, tone("foreground"), tone("secondary"), 4.5);
      pair(`${mode} secondary hover`, tone("foreground"), tone("secondary-hover"), 4.5);
      pair(`${mode} success badge`, tone("success-foreground"), tone("success-muted"), 4.5);
      pair(`${mode} warning badge`, tone("warning-foreground"), tone("warning-muted"), 4.5);
      pair(`${mode} danger badge`, tone("danger-foreground"), tone("danger-muted"), 4.5);
      pair(`${mode} info badge`, tone("info-foreground"), tone("info-muted"), 4.5);
      pair(`${mode} highlight badge`, tone("highlight-foreground"), tone("highlight-muted"), 4.5);
      pair(`${mode} switch`, tone("switch-background"), tone("background"), 3);
      pair(`${mode} scrollbar`, tone("scrollbar-thumb"), tone("scrollbar-track"), 3);
      pair(`${mode} scrollbar on page`, tone("scrollbar-thumb"), tone("background"), 3);
      hairline(`${mode} sidebar border`, tone("sidebar-border"), tone("sidebar"));
      const fills = {
        background: "input-background",
        card: "input-background-card",
        topbar: "input-background-topbar",
        sidebar: "input-background-sidebar",
      } as const;
      for (const [surface, fillName] of Object.entries(fills)) {
        const fill = resolved(tone(fillName));
        const ground = resolved(tone(surface));
        const ratio = contrast(fill, ground);
        const label = `${mode} input fill/${surface}: ${fill} on ${ground} = ${ratio.toFixed(2)}`;
        if (mode === "light" && (surface === "card" || surface === "topbar")) {
          expect(ratio, label).toBeLessThan(1.02);
        } else if (mode === "light") {
          expect(ratio, label).toBeGreaterThan(1.2);
          expect(ratio, `${label} stays understated`).toBeLessThan(1.5);
        } else {
          expect(ratio, label).toBeGreaterThan(1.15);
          expect(ratio, `${label} stays one step`).toBeLessThan(1.35);
        }
      }
      if (mode === "light") {
        const page = resolved(tone("background"));
        const card = resolved(tone("card"));
        const cardOnPage = contrast(card, page);
        expect(cardOnPage, `light card/page = ${cardOnPage.toFixed(2)}`).toBeGreaterThan(1.2);
        expect(cardOnPage, "light card/page stays understated").toBeLessThan(1.5);
      }
      for (const chart of ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"]) {
        pair(`${mode} ${chart}/background`, tone(chart), tone("background"), 3);
        pair(`${mode} ${chart}/card`, tone(chart), tone("card"), 3);
      }
    }

    pair("code text", "--code-foreground", "--code-background", 4.5);
    pair("code muted", "--code-muted", "--code-background", 4.5);
    pair("code success", "--code-success", "--code-background", 4.5);
    hairline("code border", "--code-border", "--code-background");
  });

  it("maps semantic tokens through light-dark so a custom theme can override either half", () => {
    for (const name of ["background", "foreground", "primary", "primary-foreground", "border", "ring", "muted-foreground"]) {
      expect(css).toContain(
        `--${name}: light-dark(var(--ds-color-${name}-light), var(--ds-color-${name}-dark));`,
      );
    }
    expect(css).toContain(
      "--border-strong: light-dark(var(--ds-color-border-light), var(--ds-color-border-dark));",
    );
    expect(css).toContain(
      "--input: light-dark(var(--ds-color-border-light), var(--ds-color-border-dark));",
    );
    expect(css).toContain(
      "--topbar: light-dark(var(--ds-color-topbar-light), var(--ds-color-topbar-dark));",
    );
    for (const name of ["input-background", "input-background-card", "input-background-topbar", "input-background-sidebar"]) {
      expect(css).toContain(
        `--${name}: light-dark(var(--ds-color-${name}-light), var(--ds-color-${name}-dark));`,
      );
    }
    expect(css).toContain('color-scheme: light dark;');
    expect(css).toContain(':root[data-theme="light"]');
    expect(css).toContain(':root[data-theme="dark"]');
  });
});
