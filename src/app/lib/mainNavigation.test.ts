import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import "../../design-systems";
import { DESIGN_SYSTEMS, matchDesignSystem, setDesignSystems } from "../../design-systems/catalog";
import { web } from "../../design-systems/web";
import { mobile } from "../../design-systems/mobile";
import { marketing } from "../../design-systems/marketing";
import { data } from "../../design-systems/data";
import { internal } from "../../design-systems/internal";
import { buildSearchIndex, searchRecords } from "./componentSearch";
import {
  MAIN_NAVIGATION_KEY,
  RESERVED_NAV_SLUGS,
  addNavigationSection,
  canHideOrDeleteSection,
  defaultMainNavigation,
  descriptionAfterTemplateChange,
  deleteNavigationSection,
  formatNavSlug,
  isMutationError,
  moveNavigationSection,
  parseMainNavigation,
  renameNavigationSection,
  resolveMainNavigation,
  resolvedSectionDescription,
  SECTION_DESCRIPTION_MAX_LENGTH,
  serializeMainNavigation,
  normalizeSectionDescription,
  validateSectionDescription,
  setNavigationSectionVisible,
  uniqueNavSlug,
  validateNavSlug,
} from "./mainNavigation";
import { NAV_TEMPLATE_IDS, NAV_TEMPLATES, navTemplateById } from "./navTemplates";
import {
  findSystemRoute,
  redirectForMainNavigation,
  resolveNavigation,
  templateSeedSummary,
} from "./resolveNavigation";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

afterEach(() => {
  setDesignSystems([web, mobile, marketing, data, internal]);
});

describe("main navigation persistence", () => {
  it("stores the config under the main_navigation site setting key", () => {
    expect(MAIN_NAVIGATION_KEY).toBe("main_navigation");
  });

  it("round-trips a valid config and keeps the documented shape", () => {
    const config = defaultMainNavigation();
    const added = addNavigationSection(config, {
      id: "custom-partners",
      label: "Partners",
      slug: "partners",
      templateId: "marketing",
    });
    expect(isMutationError(added)).toBe(false);
    if (isMutationError(added)) return;
    const raw = serializeMainNavigation(added);
    const parsed = parseMainNavigation(raw);
    expect(parsed).toEqual(added);
    expect(JSON.parse(raw)).toMatchObject({
      version: 1,
      sections: expect.arrayContaining([
        expect.objectContaining({ id: "web", slug: "", builtin: true, visible: true }),
        expect.objectContaining({ id: "custom-partners", slug: "partners", templateId: "marketing" }),
      ]),
    });
  });

  it("falls back to the built-in sections when unset, invalid, or empty", () => {
    const defaults = defaultMainNavigation();
    expect(resolveMainNavigation(null).sections.map(section => section.id)).toEqual(
      defaults.sections.map(section => section.id),
    );
    expect(parseMainNavigation("")).toBeNull();
    expect(parseMainNavigation("{")).toBeNull();
    expect(parseMainNavigation({ version: 1, sections: [] })).toBeNull();
    expect(parseMainNavigation({ version: 1, sections: [{ id: "web" }] })).toBeNull();
    expect(resolveMainNavigation("not-json").sections).toHaveLength(5);
    expect(resolveNavigation(resolveMainNavigation(undefined)).visible.map(system => system.id)).toEqual([
      "web",
      "mobile",
      "marketing",
      "data",
      "internal",
    ]);
  });

  it("falls back to built-in and template descriptions and enforces the 80-character limit", () => {
    expect(SECTION_DESCRIPTION_MAX_LENGTH).toBe(80);
    expect(resolvedSectionDescription({
      id: "mobile",
      label: "Mobile",
      slug: "mobile",
      visible: true,
      builtin: true,
    })).toBe("React Native components for iOS and Android");
    expect(resolvedSectionDescription({
      id: "custom-blank",
      label: "Sandbox",
      slug: "sandbox",
      visible: true,
      builtin: false,
      templateId: "blank",
    })).toBe("Overview landing page only, with an empty sidebar.");

    const long = "A".repeat(90);
    expect(validateSectionDescription(long)).toMatch(/80/);
    expect(normalizeSectionDescription(`  ${long}  `)).toHaveLength(80);
    expect(normalizeSectionDescription("  Native   components  ")).toBe("Native components");

    const renamed = renameNavigationSection(defaultMainNavigation(), "mobile", {
      label: "Mobile",
      slug: "mobile",
      description: "Handheld UI kit",
    });
    expect(isMutationError(renamed)).toBe(false);
    if (isMutationError(renamed)) return;
    expect(renamed.sections.find(section => section.id === "mobile")?.description).toBe("Handheld UI kit");
    expect(resolveNavigation(renamed).all.find(system => system.id === "mobile")?.description).toBe("Handheld UI kit");

    const tooLong = renameNavigationSection(defaultMainNavigation(), "web", {
      label: "Web",
      slug: "",
      description: long,
    });
    expect(tooLong).toEqual({ error: "Use 80 characters or fewer." });

    const parsed = parseMainNavigation({
      version: 1,
      sections: [{
        id: "mobile",
        label: "Mobile",
        slug: "mobile",
        visible: true,
        builtin: true,
        description: `${"B".repeat(90)}`,
      }, {
        id: "web",
        label: "Web",
        slug: "",
        visible: true,
        builtin: true,
      }],
    });
    expect(parsed?.sections.find(section => section.id === "mobile")?.description).toHaveLength(80);
    expect(resolvedSectionDescription(parsed!.sections.find(section => section.id === "web")!)).toBe(
      "React component library for web applications",
    );
    expect(JSON.parse(serializeMainNavigation(parsed!)).sections[0].description).toHaveLength(80);
  });

  it("pre-fills each starter scaffold with the exact built-in section description", () => {
    const builtins = {
      web: web.description,
      mobile: mobile.description,
      marketing: marketing.description,
      data: data.description,
      internal: internal.description,
    } as const;
    expect(navTemplateById("blank").description).toBe("Overview landing page only, with an empty sidebar.");
    for (const [id, description] of Object.entries(builtins)) {
      expect(navTemplateById(id).description).toBe(description);
      expect(description.length).toBeLessThanOrEqual(SECTION_DESCRIPTION_MAX_LENGTH);
      const added = addNavigationSection(defaultMainNavigation(), {
        id: `custom-${id}`,
        label: id,
        slug: `kit-${id}`,
        templateId: id as "web" | "mobile" | "marketing" | "data" | "internal",
      });
      expect(isMutationError(added)).toBe(false);
      if (isMutationError(added)) return;
      expect(added.sections.find(entry => entry.id === `custom-${id}`)?.description).toBe(description);
    }
  });

  it("updates an untouched description when the starter scaffold changes and keeps a manual edit", () => {
    expect(descriptionAfterTemplateChange(web.description, false, "mobile")).toBe(mobile.description);
    expect(descriptionAfterTemplateChange(mobile.description, false, "internal")).toBe(internal.description);
    expect(descriptionAfterTemplateChange("Handheld UI kit", true, "marketing")).toBe("Handheld UI kit");
  });

  it("keeps site_settings publicly readable and admin-writable", () => {
    const created = read("supabase/migrations/20261215000000_site_settings.sql");
    const approval = read("supabase/migrations/20261220000000_account_approval.sql");
    expect(created).toMatch(/anyone reads site settings/);
    expect(created).toMatch(/to anon, authenticated/);
    expect(approval).toMatch(/admins insert site settings/);
    expect(approval).toMatch(/admins update site settings/);
    expect(approval).toMatch(/is_admin\(\)/);
  });
});

describe("slug formatting and validation", () => {
  it("formats labels as kebab-case", () => {
    expect(formatNavSlug("Data & Analytics")).toBe("data-analytics");
    expect(formatNavSlug("  Hello World  ")).toBe("hello-world");
    expect(uniqueNavSlug("Admin", defaultMainNavigation().sections)).toBe("admin-2");
  });

  it("accepts kebab-case and rejects other shapes", () => {
    const sections = defaultMainNavigation().sections;
    expect(validateNavSlug({ slug: "partner-docs", sections })).toBeNull();
    expect(validateNavSlug({ slug: "Partner", sections })).toMatch(/lowercase/);
    expect(validateNavSlug({ slug: "partner_docs", sections })).toMatch(/lowercase/);
    expect(validateNavSlug({ slug: "-partner", sections })).toMatch(/lowercase/);
    expect(validateNavSlug({ slug: "", sections })).toMatch(/slug/);
    expect(validateNavSlug({ slug: "", sections, allowEmpty: true })).toBeNull();
  });

  it("rejects duplicates and every reserved route", () => {
    const sections = defaultMainNavigation().sections;
    expect(validateNavSlug({ slug: "mobile", sections })).toMatch(/already used/);
    expect(validateNavSlug({ slug: "mobile", sections, ignoreId: "mobile" })).toBeNull();
    for (const slug of RESERVED_NAV_SLUGS) {
      expect(validateNavSlug({ slug, sections })).toBe("That URL is reserved.");
    }
    expect([...RESERVED_NAV_SLUGS]).toEqual([
      "admin",
      "login",
      "forgot-password",
      "reset-password",
      "components",
      "drafts",
      "storybook",
    ]);
  });
});

describe("scaffold templates", () => {
  it("exposes the six starter presets as typed templates", () => {
    expect(NAV_TEMPLATES.map(template => template.label)).toEqual([
      "Blank",
      "Web",
      "Mobile",
      "Marketing",
      "Data & Analytics",
      "Internal Tools",
    ]);
    expect([...NAV_TEMPLATE_IDS]).toEqual(["blank", "web", "mobile", "marketing", "data", "internal"]);
  });

  it("seeds Blank with an overview landing page and an empty sidebar", () => {
    const seeded = templateSeedSummary("blank", "sandbox");
    expect(seeded.nav).toEqual([]);
    expect(seeded.childCount).toBe(0);
    expect(seeded.defaultPath).toBe("/sandbox");
  });

  it("seeds Web, Mobile, Marketing, Data, and Internal Tools from the built-in packs", () => {
    const cases = [
      ["web", web, "web-kit"],
      ["mobile", mobile, "mobile-kit"],
      ["marketing", marketing, "marketing-kit"],
      ["data", data, "data-kit"],
      ["internal", internal, "internal-kit"],
    ] as const;
    for (const [templateId, builtin, slug] of cases) {
      const seeded = templateSeedSummary(templateId, slug);
      expect(seeded.nav.map(section => section.title)).toEqual(builtin.nav.map(section => section.title));
      expect(seeded.nav.map(section => section.items.map(item => item.label))).toEqual(
        builtin.nav.map(section => section.items.map(item => item.label)),
      );
      expect(seeded.childCount).toBe(builtin.nav.reduce((sum, section) => sum + section.items.length, 0));
      expect(seeded.defaultPath).toBe(`/${slug}`);
      expect(seeded.paths.every(path => path === `/${slug}` || path.startsWith(`/${slug}/`))).toBe(true);
    }
  });
});

describe("delete and hide guardrails", () => {
  it("prevents hiding or deleting the last remaining visible section", () => {
    let config = defaultMainNavigation();
    for (const id of ["mobile", "marketing", "data", "internal"]) {
      const hidden = setNavigationSectionVisible(config, id, false);
      expect(isMutationError(hidden)).toBe(false);
      if (isMutationError(hidden)) return;
      config = hidden;
    }
    expect(canHideOrDeleteSection(config, "web")).toBe(false);
    expect(setNavigationSectionVisible(config, "web", false)).toEqual({
      error: "Keep at least one visible section.",
    });
    expect(deleteNavigationSection(config, "web")).toEqual({
      error: "Keep at least one visible section.",
    });
  });

  it("allows deleting a hidden section while another visible section remains", () => {
    const hidden = setNavigationSectionVisible(defaultMainNavigation(), "mobile", false);
    expect(isMutationError(hidden)).toBe(false);
    if (isMutationError(hidden)) return;
    const deleted = deleteNavigationSection(hidden, "mobile");
    expect(isMutationError(deleted)).toBe(false);
    if (isMutationError(deleted)) return;
    expect(deleted.sections.some(section => section.id === "mobile")).toBe(false);
  });
});

describe("routing, visibility, ordering, and search", () => {
  it("resolves custom sections onto dynamic prefixes and remaps renamed built-ins", () => {
    let config = defaultMainNavigation();
    const added = addNavigationSection(config, {
      id: "custom-partners",
      label: "Partners",
      slug: "partners",
      templateId: "marketing",
    });
    expect(isMutationError(added)).toBe(false);
    if (isMutationError(added)) return;
    config = added;
    const renamed = renameNavigationSection(config, "mobile", { label: "Apps", slug: "apps" });
    expect(isMutationError(renamed)).toBe(false);
    if (isMutationError(renamed)) return;
    const resolved = resolveNavigation(renamed);
    setDesignSystems(resolved.visible, resolved.all);

    expect(resolved.visible.map(system => system.id)).toContain("custom-partners");
    expect(matchDesignSystem("/partners/components/hero")?.id).toBe("custom-partners");
    expect(matchDesignSystem("/apps/components/button")?.label).toBe("Apps");
    expect(findSystemRoute(resolved.all.find(system => system.id === "custom-partners")!, "/partners")).toBeTruthy();
    expect(findSystemRoute(resolved.all.find(system => system.id === "custom-partners")!, "/partners/components/hero")).toBeTruthy();
    expect(redirectForMainNavigation("/mobile/components/button", resolved)).toBe("/apps/components/button");
  });

  it("honors order and drops hidden sections from public nav and search", () => {
    let config = defaultMainNavigation();
    const moved = moveNavigationSection(config, "internal", "up");
    const hidden = setNavigationSectionVisible(moved, "marketing", false);
    expect(isMutationError(hidden)).toBe(false);
    if (isMutationError(hidden)) return;
    const resolved = resolveNavigation(hidden);
    expect(resolved.visible.map(system => system.id)).toEqual([
      "web",
      "mobile",
      "internal",
      "data",
    ]);
    expect(resolved.all.map(system => system.id)).toContain("marketing");
    expect(redirectForMainNavigation("/marketing/components/hero", resolved)).toBe("/");

    const index = buildSearchIndex({
      segments: resolved.visible,
      read: (_id, fallback) => fallback,
      addedNavItems: [],
    });
    expect(searchRecords(index, "Hero").some(hit => hit.path.startsWith("/marketing"))).toBe(false);
    expect(searchRecords(index, "Button")[0]?.path).toBe("/components/button");
  });

  it("resolves a custom section landing page and child route", () => {
    const added = addNavigationSection(defaultMainNavigation(), {
      id: "custom-partners",
      label: "Partners",
      slug: "partners",
      templateId: "marketing",
    });
    expect(isMutationError(added)).toBe(false);
    if (isMutationError(added)) return;
    const resolved = resolveNavigation(added);
    setDesignSystems(resolved.visible, resolved.all);
    const partners = resolved.all.find(system => system.id === "custom-partners");
    expect(partners?.defaultPath).toBe("/partners");
    expect(findSystemRoute(partners!, "/partners")?.Component).toBeTruthy();
    expect(findSystemRoute(partners!, "/partners/components/hero")).toBeTruthy();
    expect(matchDesignSystem("/partners/components/hero")?.id).toBe("custom-partners");
    expect(matchDesignSystem("/partners")?.id).toBe("custom-partners");
  });

  it("registers dynamic segment routes beside the built-in docs routes", () => {
    const routes = read("src/app/routes.tsx");
    expect(routes).toMatch(/path: ":segmentSlug"/);
    expect(routes).toMatch(/path: ":segmentSlug\/\*"/);
    expect(routes).toMatch(/DynamicSegmentPage/);
  });

  it("keeps the default catalog on the built-in order when no config is stored", () => {
    expect(DESIGN_SYSTEMS.map(system => system.id)).toEqual([
      "web",
      "mobile",
      "marketing",
      "data",
      "internal",
    ]);
  });
});
