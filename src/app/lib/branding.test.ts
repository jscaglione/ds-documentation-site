import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BRANDING_CACHE_KEY,
  BRANDING_KEY,
  DEFAULT_BRAND_ICON,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRANDING,
  applyDocumentTitle,
  applyFavicon,
  brandingFromSetup,
  defaultFaviconSvg,
  faviconDataUri,
  faviconSvgForIcon,
  formatDocumentTitle,
  pageTitleForPath,
  displayBrandVersion,
  parseBranding,
  readBrandingCache,
  resolveBranding,
  serializeBranding,
  validateBrandName,
  validateBrandVersion,
  writeBrandingCache,
} from "./branding";
import { finishSetup, defaultSetupForm } from "./workspaceSetup";
import { EMPTY_DOC_STATE } from "./api";
import "../../design-systems";
import { DESIGN_SYSTEMS } from "../../design-systems";

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("branding parse and resolve", () => {
  it("stores branding under the branding site setting key", () => {
    expect(BRANDING_KEY).toBe("branding");
  });

  it("parses a stored name and icon and rejects invalid payloads", () => {
    expect(parseBranding('{"name":"Acme UI","icon":"Layers"}')).toEqual({ name: "Acme UI", icon: "Layers", version: "" });
    expect(parseBranding('{"name":"Sallie DS","icon":"Gem","version":"1.0"}')).toEqual({
      name: "Sallie DS",
      icon: "Gem",
      version: "1.0",
    });
    expect(parseBranding({ name: "  Northstar  ", icon: "not-an-icon" })).toEqual({
      name: "Northstar",
      icon: DEFAULT_BRAND_ICON,
      version: "",
    });
    expect(parseBranding("")).toBeNull();
    expect(parseBranding("{")).toBeNull();
    expect(parseBranding({ name: "" })).toBeNull();
    expect(parseBranding(null)).toBeNull();
  });

  it("round-trips serialize and parse", () => {
    const branding = { name: "Acme UI", icon: "Sparkles" as const, version: "1.0" };
    expect(parseBranding(serializeBranding(branding))).toEqual(branding);
    expect(serializeBranding({ name: "Acme UI", icon: "Sparkles", version: "" })).toBe('{"name":"Acme UI","icon":"Sparkles"}');
  });

  it("falls back to the current default name and icon", () => {
    expect(resolveBranding({})).toEqual(DEFAULT_BRANDING);
    expect(resolveBranding({ stored: null, legacyName: null })).toEqual({
      name: DEFAULT_BRAND_NAME,
      icon: DEFAULT_BRAND_ICON,
      version: "",
    });
    expect(DEFAULT_BRAND_NAME).toBe("DS Docs");
  });

  it("uses a legacy workspace-name only when branding is unset", () => {
    expect(resolveBranding({ stored: null, legacyName: "Acme UI" })).toEqual({
      name: "Acme UI",
      icon: DEFAULT_BRAND_ICON,
      version: "",
    });
    expect(resolveBranding({
      stored: { name: "Northstar", icon: "Gem", version: "2.1" },
      legacyName: "Acme UI",
    })).toEqual({ name: "Northstar", icon: "Gem", version: "2.1" });
  });

  it("shows a leading v once and hides an empty design system version", () => {
    expect(displayBrandVersion("")).toBeNull();
    expect(displayBrandVersion("1.0")).toBe("v1.0");
    expect(displayBrandVersion("v1.0")).toBe("v1.0");
    expect(displayBrandVersion("V2")).toBe("v2");
    expect(validateBrandVersion("")).toBeNull();
    expect(validateBrandVersion("123456789012345678901")).toMatch(/20/);
  });

  it("validates the name with the same rules as the setup wizard", () => {
    expect(validateBrandName("")).toBe("Enter a design system name.");
    expect(validateBrandName("A")).toBe("Use at least 2 characters.");
    expect(validateBrandName("Acme UI")).toBeNull();
  });
});

describe("branding cache", () => {
  it("reads and writes the last resolved branding", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    writeBrandingCache({ name: "Acme UI", icon: "Layers", version: "1.0" }, storage);
    expect(store.get(BRANDING_CACHE_KEY)).toContain("Acme UI");
    expect(readBrandingCache(storage)).toEqual({ name: "Acme UI", icon: "Layers", version: "1.0" });
  });
});

describe("title and favicon", () => {
  it("formats the tab title as Page · Name", () => {
    expect(formatDocumentTitle("Button", "Acme UI")).toBe("Button · Acme UI");
    expect(formatDocumentTitle("Overview", "DS Docs")).toBe("Overview · DS Docs");
    expect(formatDocumentTitle("", "Acme UI")).toBe("Acme UI");
  });

  it("keeps the production folder prefix from changing the page title", () => {
    expect(pageTitleForPath("/ds-documentation-site/")).toBe("Overview");
    expect(pageTitleForPath("/ds-documentation-site/components/button")).toBe("Button");
    expect(pageTitleForPath("/admin")).toBe("Settings");
    expect(pageTitleForPath("/login")).toBe("Sign in");
    expect(pageTitleForPath("/components/button", "Button")).toBe("Button");
  });

  it("builds a data-URI favicon that does not depend on the deploy folder", () => {
    const svg = defaultFaviconSvg();
    expect(svg).toContain("#2B3FE7");
    const uri = faviconDataUri(svg);
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    expect(uri).not.toContain("/ds-documentation-site");
    expect(faviconSvgForIcon("Layers", "<path d='M1 1'/>")).toContain("<path d='M1 1'/>");
    expect(faviconSvgForIcon("default")).toBe(svg);
  });

  it("writes the title and favicon onto the document", () => {
    const attrs: Record<string, string> = {};
    const link = {
      setAttribute: (name: string, value: string) => { attrs[name] = value; },
    };
    const doc = {
      title: "",
      querySelector: () => link,
      createElement: () => link,
      head: { appendChild: () => {} },
    };
    applyDocumentTitle("Button · Acme UI", doc);
    applyFavicon(defaultFaviconSvg(), doc);
    expect(doc.title).toBe("Button · Acme UI");
    expect(attrs.type).toBe("image/svg+xml");
    expect(attrs.href.startsWith("data:image/svg+xml,")).toBe(true);
  });
});

describe("wizard branding path", () => {
  it("returns branding from the setup form so the wizard can save site settings", () => {
    const result = finishSetup({
      form: {
        ...defaultSetupForm(),
        step: 3,
        name: "Acme UI",
        icon: "Layers",
        version: "1.0",
      },
      current: { ...EMPTY_DOC_STATE },
      systems: DESIGN_SYSTEMS,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.branding).toEqual({ name: "Acme UI", icon: "Layers", version: "1.0" });
    expect(result.state.edits["workspace-name"]).toBe("Acme UI");
    expect(brandingFromSetup(result.branding)).toEqual({ name: "Acme UI", icon: "Layers", version: "1.0" });
  });

  it("falls unknown wizard icons back to the default mark", () => {
    expect(brandingFromSetup({ name: "Acme UI", icon: "upload.svg" })).toEqual({
      name: "Acme UI",
      icon: DEFAULT_BRAND_ICON,
      version: "",
    });
  });
});

describe("site_settings access", () => {
  it("keeps any site_settings key publicly readable and admin-writable", () => {
    const created = read("supabase/migrations/20261215000000_site_settings.sql");
    const approval = read("supabase/migrations/20261220000000_account_approval.sql");
    expect(created).toMatch(/anyone reads site settings/);
    expect(created).toMatch(/to anon, authenticated/);
    expect(created).toMatch(/using \(true\)/);
    expect(approval).toMatch(/admins insert site settings/);
    expect(approval).toMatch(/admins update site settings/);
    expect(approval).toMatch(/is_admin\(\)/);
  });
});
