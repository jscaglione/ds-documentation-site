/** Browser preference for the docs theme. Absent or unknown values mean system. */
export const THEME_STORAGE_KEY = "ds-color-scheme";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  if (value === "light" || value === "dark") return value;
  return "system";
}

/** System follows the OS. An explicit light or dark choice stays put when the OS changes. */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === "system") return prefersDark ? "dark" : "light";
  return choice;
}

/** Value for `<meta name="color-scheme">`. `light dark` means follow the OS. */
export function colorSchemeContent(choice: ThemeChoice): "light" | "dark" | "light dark" {
  if (choice === "light") return "light";
  if (choice === "dark") return "dark";
  return "light dark";
}

export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readThemeChoice(storage: Pick<ThemeStorage, "getItem">): ThemeChoice {
  try {
    return parseThemeChoice(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

/** System removes the key so a later OS change is not pinned by a stale value. */
export function writeThemeChoice(
  storage: Pick<ThemeStorage, "setItem" | "removeItem">,
  choice: ThemeChoice,
): void {
  try {
    if (choice === "system") storage.removeItem(THEME_STORAGE_KEY);
    else storage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Site data can be blocked. The choice still applies for this view.
  }
}

export interface ThemeDocument {
  documentElement: { setAttribute(name: string, value: string): void };
  colorSchemeMeta: { setAttribute(name: string, value: string): void } | null;
}

/**
 * Pins the theme before paint and on later changes.
 * `data-theme` is the choice (`system` included), not the resolved scheme,
 * so CSS can keep following the OS while that choice is selected.
 */
export function applyTheme(doc: ThemeDocument, choice: ThemeChoice): void {
  doc.documentElement.setAttribute("data-theme", choice);
  doc.colorSchemeMeta?.setAttribute("content", colorSchemeContent(choice));
}
