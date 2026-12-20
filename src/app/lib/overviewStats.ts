import { DESIGN_SYSTEMS } from "../../design-systems/catalog";
import type { DesignSystem } from "../../design-systems/createDesignSystem";
import { PALETTE_STEPS, SEMANTIC_COLORS } from "../pages/ColorsPage";
import { SPACING_SCALE } from "../pages/SpacingPage";
import { TYPE_SCALE } from "../pages/TypographyPage";
import { hiddenNavKey } from "./navDeletion";

export interface OverviewStat {
  id: string;
  label: string;
  value: string;
}

export interface OverviewStatOptions {
  systemId?: string;
  hiddenNavItems?: Iterable<string>;
  addedNavItems?: { id: string; sectionKey: string }[];
}

const STORY_MODULES = import.meta.glob("../../**/*.stories.tsx", { eager: true }) as Record<
  string,
  Record<string, unknown>
>;

export function countDocumentedColorSwatches(): number {
  return SEMANTIC_COLORS.reduce(
    (total, group) => total + group.swatches.filter(swatch => swatch.token.startsWith("--")).length,
    0,
  );
}

/** Built-in token definitions documented on the foundation pages. */
export function countBuiltInDesignTokens(): number {
  return countDocumentedColorSwatches() + PALETTE_STEPS.length + TYPE_SCALE.length + SPACING_SCALE.length;
}

export function countStorybookStories(
  modules: Record<string, Record<string, unknown>> = STORY_MODULES,
): number {
  let count = 0;
  for (const mod of Object.values(modules)) {
    for (const [name, value] of Object.entries(mod)) {
      if (name === "default") continue;
      if (value && typeof value === "object") count += 1;
    }
  }
  return count;
}

function systemById(systemId: string): DesignSystem | undefined {
  return DESIGN_SYSTEMS.find(ds => ds.id === systemId) ?? DESIGN_SYSTEMS[0];
}

function hiddenSet(hiddenNavItems?: Iterable<string>): Set<string> {
  return new Set(hiddenNavItems ?? []);
}

export function countDocumentedComponents(options: OverviewStatOptions = {}): number {
  const system = systemById(options.systemId ?? "web");
  if (!system) return 0;
  const hidden = hiddenSet(options.hiddenNavItems);
  const section = system.nav.find(entry => entry.title === "Components");
  const builtIn = (section?.items ?? []).filter(
    item => !hidden.has(hiddenNavKey(system.id, item.path)),
  ).length;
  const added = (options.addedNavItems ?? []).filter(
    item => item.sectionKey === `${system.id}:Components`,
  ).length;
  return builtIn + added;
}

export function countDocumentedPages(options: OverviewStatOptions = {}): number {
  const system = systemById(options.systemId ?? "web");
  if (!system) return 0;
  const hidden = hiddenSet(options.hiddenNavItems);
  const builtIn = system.nav.reduce(
    (total, section) =>
      total + section.items.filter(item => !hidden.has(hiddenNavKey(system.id, item.path))).length,
    0,
  );
  const added = (options.addedNavItems ?? []).filter(item =>
    item.sectionKey.startsWith(`${system.id}:`),
  ).length;
  return builtIn + added;
}

export function overviewStats(options: OverviewStatOptions = {}): OverviewStat[] {
  return [
    {
      id: "components",
      label: "Components",
      value: String(countDocumentedComponents(options)),
    },
    {
      id: "design-tokens",
      label: "Design tokens",
      value: String(countBuiltInDesignTokens()),
    },
    {
      id: "storybook-stories",
      label: "Storybook stories",
      value: String(countStorybookStories()),
    },
    {
      id: "accessibility-target",
      label: "Accessibility target",
      value: "WCAG AA",
    },
  ];
}
