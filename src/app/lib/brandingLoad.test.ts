import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSiteSetting = vi.fn();
const loadDocState = vi.fn();
const saveSiteSetting = vi.fn();

vi.mock("./api", () => ({
  loadSiteSetting: (...args: unknown[]) => loadSiteSetting(...args),
  loadDocState: (...args: unknown[]) => loadDocState(...args),
  saveSiteSetting: (...args: unknown[]) => saveSiteSetting(...args),
  STORYBOOK_URL_KEY: "storybook_url",
  loadAiAssistSettings: async () => ({}),
  saveAiAssistSettings: async () => {},
  aiAssistStatus: async () => ({}),
}));

vi.mock("./supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

describe("branding load and save", () => {
  beforeEach(() => {
    loadSiteSetting.mockReset();
    loadDocState.mockReset();
    saveSiteSetting.mockReset();
  });

  it("loads stored branding from site settings", async () => {
    loadSiteSetting.mockResolvedValue('{"name":"Acme UI","icon":"Layers"}');
    const { loadResolvedBranding } = await import("../contexts/SiteSettingsContext");
    await expect(loadResolvedBranding()).resolves.toEqual({ name: "Acme UI", icon: { type: "preset", name: "Layers" }, version: "" });
  });

  it("loads a stored design system version", async () => {
    loadSiteSetting.mockResolvedValue('{"name":"Sallie DS","icon":"Gem","version":"1.0"}');
    const { loadResolvedBranding } = await import("../contexts/SiteSettingsContext");
    await expect(loadResolvedBranding()).resolves.toEqual({ name: "Sallie DS", icon: { type: "preset", name: "Gem" }, version: "1.0" });
    expect(loadDocState).not.toHaveBeenCalled();
  });

  it("falls back to the legacy workspace name when branding is unset", async () => {
    loadSiteSetting.mockResolvedValue(null);
    loadDocState.mockResolvedValue({ edits: { "workspace-name": "Northstar" } });
    const { loadResolvedBranding } = await import("../contexts/SiteSettingsContext");
    await expect(loadResolvedBranding()).resolves.toEqual({ name: "Northstar", icon: { type: "preset", name: "default" }, version: "" });
  });

  it("falls back to the default name and icon when loading fails", async () => {
    loadSiteSetting.mockRejectedValue(new Error("network"));
    const { loadResolvedBranding } = await import("../contexts/SiteSettingsContext");
    await expect(loadResolvedBranding()).resolves.toEqual({ name: "DS Docs", icon: { type: "preset", name: "default" }, version: "" });
  });

  it("saves branding as JSON under the branding key", async () => {
    saveSiteSetting.mockResolvedValue(undefined);
    const { serializeBranding, BRANDING_KEY } = await import("./branding");
    await saveSiteSetting(BRANDING_KEY, serializeBranding({ name: "Acme UI", icon: { type: "preset", name: "Gem" }, version: "1.0" }));
    expect(saveSiteSetting).toHaveBeenCalledWith("branding", '{"name":"Acme UI","icon":{"type":"preset","name":"Gem"},"version":"1.0"}');
  });
});
