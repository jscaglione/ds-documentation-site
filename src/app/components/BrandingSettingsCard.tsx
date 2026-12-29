import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import {
  DEFAULT_BRAND_ICON,
  isBrandIconId,
  validateBrandName,
  type BrandIconId,
} from "../lib/branding";
import { BrandIconPicker } from "./BrandIconPicker";
import { BrandMark } from "./BrandMark";

export function BrandingSettingsCard() {
  const { isAdmin } = useAuth();
  const { branding, brandingLoaded, saveBranding } = useSiteSettings();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [iconDraft, setIconDraft] = useState<BrandIconId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!isAdmin) return null;

  const name = nameDraft ?? branding.name;
  const icon = iconDraft ?? branding.icon;

  async function onSave() {
    const nameError = validateBrandName(name);
    if (nameError) {
      setSaved(false);
      setError(nameError);
      return;
    }
    const nextIcon = isBrandIconId(icon) ? icon : DEFAULT_BRAND_ICON;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await saveBranding({ name: name.trim(), icon: nextIcon });
      setNameDraft(null);
      setIconDraft(null);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save branding");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-branding-settings=""
      style={{
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        background: "var(--card)",
        padding: "20px",
      }}
    >
      <h2 style={{ fontFamily: "var(--font-sans)", fontSize: "1rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 6px" }}>
        Design system branding
      </h2>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", color: "var(--muted-foreground)", margin: "0 0 16px", lineHeight: 1.6 }}>
        Name and icon shown in the site header, browser tab, and favicon. Every visitor can read these values. Only admins can change them.
      </p>

      <div className="flex items-center gap-2.5 mb-4">
        <BrandMark icon={icon} />
        <span style={{ fontFamily: "var(--font-sans)", fontWeight: 600, fontSize: "0.9375rem", color: "var(--foreground)" }}>
          {name.trim() || branding.name}
        </span>
      </div>

      <label className="flex flex-col gap-1.5 mb-4">
        <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--foreground)" }}>
          Design system name
        </span>
        <input
          type="text"
          value={brandingLoaded ? name : ""}
          disabled={!brandingLoaded || busy}
          placeholder={brandingLoaded ? "DS Docs" : "Loading…"}
          autoComplete="organization"
          onChange={event => { setNameDraft(event.target.value); setSaved(false); setError(null); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void onSave(); } }}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.875rem",
            padding: "8px 10px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--input-background)",
            color: "var(--foreground)",
            outline: "none",
            width: "100%",
          }}
        />
      </label>

      <div className="mb-4">
        <p id="branding-icon-label" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 8px" }}>
          Icon
        </p>
        <BrandIconPicker
          value={icon}
          labelledBy="branding-icon-label"
          onChange={next => { setIconDraft(next); setSaved(false); setError(null); }}
        />
      </div>

      <button
        type="button"
        onClick={() => void onSave()}
        disabled={!brandingLoaded || busy}
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: "0.8125rem",
          fontWeight: 600,
          color: "var(--primary-foreground)",
          background: brandingLoaded && !busy ? "var(--primary)" : "var(--muted-foreground)",
          border: "none",
          borderRadius: "var(--radius)",
          padding: "8px 14px",
          cursor: brandingLoaded && !busy ? "pointer" : "default",
        }}
      >
        {busy ? "Saving…" : "Save branding"}
      </button>

      {error && (
        <p role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--danger-foreground)", margin: "10px 0 0" }}>
          {error}
        </p>
      )}
      {saved && !error && (
        <p style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--success-foreground)", margin: "10px 0 0" }}>
          Saved. The header, tab title, and favicon now use this name and icon.
        </p>
      )}
    </section>
  );
}
