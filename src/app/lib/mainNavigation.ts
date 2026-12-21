import { isNavTemplateId, navTemplateById, type NavTemplateId } from "./navTemplates";

export const MAIN_NAVIGATION_KEY = "main_navigation";
export const MAIN_NAVIGATION_VERSION = 1;

export const RESERVED_NAV_SLUGS = [
  "admin",
  "login",
  "forgot-password",
  "reset-password",
  "components",
  "drafts",
  "storybook",
] as const;

export const KEBAB_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SECTION_DESCRIPTION_MAX_LENGTH = 80;

export const BUILTIN_SECTION_IDS = ["web", "mobile", "marketing", "data", "internal"] as const;
export type BuiltinSectionId = (typeof BUILTIN_SECTION_IDS)[number];

export interface MainNavigationSection {
  id: string;
  label: string;
  /** Empty string means the site root (`/`), used by the built-in Web section. */
  slug: string;
  visible: boolean;
  builtin: boolean;
  templateId?: NavTemplateId;
  /** Short switcher/landing blurb. Empty means fall back to the built-in or template default. */
  description?: string;
}

export interface MainNavigationConfig {
  version: typeof MAIN_NAVIGATION_VERSION;
  sections: MainNavigationSection[];
}

export interface SlugValidationInput {
  slug: string;
  sections: Pick<MainNavigationSection, "id" | "slug">[];
  /** When renaming, ignore this section's current slug. */
  ignoreId?: string;
  /** Built-in Web may keep the empty root slug. */
  allowEmpty?: boolean;
}

const BUILTIN_DESCRIPTIONS: Record<BuiltinSectionId, string> = {
  web: "React component library for web applications",
  mobile: "React Native components for iOS and Android",
  marketing: "Landing page sections and campaign components",
  data: "Charts, tables, and data visualization",
  internal: "Admin interfaces, forms, and tooling components",
};

const BUILTIN_DEFAULTS: MainNavigationSection[] = [
  { id: "web", label: "Web", slug: "", visible: true, builtin: true, description: BUILTIN_DESCRIPTIONS.web },
  { id: "mobile", label: "Mobile", slug: "mobile", visible: true, builtin: true, description: BUILTIN_DESCRIPTIONS.mobile },
  { id: "marketing", label: "Marketing", slug: "marketing", visible: true, builtin: true, description: BUILTIN_DESCRIPTIONS.marketing },
  { id: "data", label: "Data & Analytics", slug: "data", visible: true, builtin: true, description: BUILTIN_DESCRIPTIONS.data },
  { id: "internal", label: "Internal Tools", slug: "internal", visible: true, builtin: true, description: BUILTIN_DESCRIPTIONS.internal },
];

export function defaultMainNavigation(): MainNavigationConfig {
  return {
    version: MAIN_NAVIGATION_VERSION,
    sections: BUILTIN_DEFAULTS.map(section => ({ ...section })),
  };
}

export function formatNavSlug(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function uniqueNavSlug(label: string, sections: Pick<MainNavigationSection, "slug">[]): string {
  const base = formatNavSlug(label) || "section";
  const taken = new Set(sections.map(section => section.slug));
  if (!taken.has(base) && !(RESERVED_NAV_SLUGS as readonly string[]).includes(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`) || (RESERVED_NAV_SLUGS as readonly string[]).includes(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

export function displayNavPrefix(slug: string): string {
  return slug ? `/${slug}` : "/";
}

export function normalizeSectionDescription(value: string | undefined | null): string {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  return trimmed.slice(0, SECTION_DESCRIPTION_MAX_LENGTH);
}

export function validateSectionDescription(value: string): string | null {
  if (value.length > SECTION_DESCRIPTION_MAX_LENGTH) {
    return `Use ${SECTION_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function defaultSectionDescription(section: Pick<MainNavigationSection, "id" | "builtin" | "templateId">): string {
  if (section.builtin && (BUILTIN_SECTION_IDS as readonly string[]).includes(section.id)) {
    return BUILTIN_DESCRIPTIONS[section.id as BuiltinSectionId];
  }
  return normalizeSectionDescription(navTemplateById(section.templateId).description);
}

export function resolvedSectionDescription(section: MainNavigationSection): string {
  const saved = normalizeSectionDescription(section.description);
  return saved || defaultSectionDescription(section);
}

/** Keep a manually edited description when the starter scaffold changes. */
export function descriptionAfterTemplateChange(
  current: string,
  touched: boolean,
  templateId: NavTemplateId,
): string {
  if (touched) return current;
  return normalizeSectionDescription(navTemplateById(templateId).description);
}

export function validateNavSlug(input: SlugValidationInput): string | null {
  const slug = input.slug.trim();
  if (!slug) {
    return input.allowEmpty ? null : "Enter a URL slug.";
  }
  if (!KEBAB_SLUG_PATTERN.test(slug)) {
    return "Use lowercase letters, numbers, and hyphens.";
  }
  if ((RESERVED_NAV_SLUGS as readonly string[]).includes(slug)) {
    return "That URL is reserved.";
  }
  const duplicate = input.sections.some(section => section.slug === slug && section.id !== input.ignoreId);
  if (duplicate) return "That URL is already used by another section.";
  return null;
}

export function visibleSectionCount(config: MainNavigationConfig): number {
  return config.sections.filter(section => section.visible).length;
}

export function canHideOrDeleteSection(config: MainNavigationConfig, id: string): boolean {
  const section = config.sections.find(entry => entry.id === id);
  if (!section) return false;
  if (!section.visible) return true;
  return visibleSectionCount(config) > 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseSection(value: unknown): MainNavigationSection | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const label = typeof value.label === "string" ? value.label.trim() : "";
  const slug = typeof value.slug === "string" ? value.slug.trim() : null;
  if (!id || !label || slug === null) return null;
  const builtin = value.builtin === true || (BUILTIN_SECTION_IDS as readonly string[]).includes(id);
  const allowEmpty = builtin && id === "web";
  if (validateNavSlug({ slug, sections: [], allowEmpty })) return null;
  const templateId = isNavTemplateId(value.templateId) ? value.templateId : undefined;
  if (!builtin && !templateId) return null;
  const description = typeof value.description === "string"
    ? normalizeSectionDescription(value.description)
    : undefined;
  return {
    id,
    label,
    slug,
    visible: value.visible !== false,
    builtin,
    ...(templateId ? { templateId } : {}),
    ...(description ? { description } : {}),
  };
}

/**
 * Parse a stored `main_navigation` value. Missing, invalid, or empty payloads
 * return null so callers can fall back to the built-in sections.
 */
export function parseMainNavigation(raw: unknown): MainNavigationConfig | null {
  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      value = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }
  if (!isRecord(value) || !Array.isArray(value.sections) || value.sections.length === 0) return null;

  const sections: MainNavigationSection[] = [];
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const entry of value.sections) {
    const section = parseSection(entry);
    if (!section) return null;
    if (ids.has(section.id) || slugs.has(section.slug)) return null;
    ids.add(section.id);
    slugs.add(section.slug);
    sections.push(section);
  }
  if (!sections.some(section => section.visible)) return null;
  return { version: MAIN_NAVIGATION_VERSION, sections };
}

export function resolveMainNavigation(raw: unknown): MainNavigationConfig {
  return parseMainNavigation(raw) ?? defaultMainNavigation();
}

export function serializeMainNavigation(config: MainNavigationConfig): string {
  return JSON.stringify({
    version: MAIN_NAVIGATION_VERSION,
    sections: config.sections.map(section => ({
      id: section.id,
      label: section.label,
      slug: section.slug,
      visible: section.visible,
      builtin: section.builtin,
      ...(section.templateId ? { templateId: section.templateId } : {}),
      description: resolvedSectionDescription(section),
    })),
  });
}

export function childItemCount(nav: { items: unknown[] }[]): number {
  return nav.reduce((sum, section) => sum + section.items.length, 0);
}

function cloneConfig(config: MainNavigationConfig): MainNavigationConfig {
  return {
    version: MAIN_NAVIGATION_VERSION,
    sections: config.sections.map(section => ({ ...section })),
  };
}

export function addNavigationSection(
  config: MainNavigationConfig,
  input: { id: string; label: string; slug: string; templateId: NavTemplateId; description?: string },
): MainNavigationConfig | { error: string } {
  const label = input.label.trim();
  if (!label) return { error: "Enter a section label." };
  const slugError = validateNavSlug({ slug: input.slug, sections: config.sections });
  if (slugError) return { error: slugError };
  const descriptionError = validateSectionDescription(input.description ?? "");
  if (descriptionError) return { error: descriptionError };
  if (config.sections.some(section => section.id === input.id)) {
    return { error: "That section already exists." };
  }
  const description = normalizeSectionDescription(input.description)
    || defaultSectionDescription({ id: input.id, builtin: false, templateId: input.templateId });
  const next = cloneConfig(config);
  next.sections.push({
    id: input.id,
    label,
    slug: input.slug.trim(),
    visible: true,
    builtin: false,
    templateId: input.templateId,
    description,
  });
  return next;
}

export function renameNavigationSection(
  config: MainNavigationConfig,
  id: string,
  input: { label: string; slug: string; description?: string },
): MainNavigationConfig | { error: string } {
  const current = config.sections.find(section => section.id === id);
  if (!current) return { error: "That section was not found." };
  const label = input.label.trim();
  if (!label) return { error: "Enter a section label." };
  const slugError = validateNavSlug({
    slug: input.slug,
    sections: config.sections,
    ignoreId: id,
    allowEmpty: current.builtin && current.id === "web",
  });
  if (slugError) return { error: slugError };
  const descriptionError = validateSectionDescription(input.description ?? "");
  if (descriptionError) return { error: descriptionError };
  const description = normalizeSectionDescription(input.description) || defaultSectionDescription(current);
  const next = cloneConfig(config);
  next.sections = next.sections.map(section =>
    section.id === id ? { ...section, label, slug: input.slug.trim(), description } : section,
  );
  return next;
}

export function moveNavigationSection(
  config: MainNavigationConfig,
  id: string,
  direction: "up" | "down",
): MainNavigationConfig {
  const index = config.sections.findIndex(section => section.id === id);
  if (index < 0) return config;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= config.sections.length) return config;
  const next = cloneConfig(config);
  const [removed] = next.sections.splice(index, 1);
  next.sections.splice(target, 0, removed);
  return next;
}

export function setNavigationSectionVisible(
  config: MainNavigationConfig,
  id: string,
  visible: boolean,
): MainNavigationConfig | { error: string } {
  const current = config.sections.find(section => section.id === id);
  if (!current) return { error: "That section was not found." };
  if (!visible && !canHideOrDeleteSection(config, id)) {
    return { error: "Keep at least one visible section." };
  }
  const next = cloneConfig(config);
  next.sections = next.sections.map(section =>
    section.id === id ? { ...section, visible } : section,
  );
  return next;
}

export function deleteNavigationSection(
  config: MainNavigationConfig,
  id: string,
): MainNavigationConfig | { error: string } {
  const current = config.sections.find(section => section.id === id);
  if (!current) return { error: "That section was not found." };
  if (!canHideOrDeleteSection(config, id)) {
    return { error: "Keep at least one visible section." };
  }
  const next = cloneConfig(config);
  next.sections = next.sections.filter(section => section.id !== id);
  if (next.sections.length === 0) return { error: "Keep at least one visible section." };
  return next;
}

export function isMutationError(
  value: MainNavigationConfig | { error: string },
): value is { error: string } {
  return "error" in value;
}
