import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useSiteSettings } from "../contexts/SiteSettingsContext";
import {
  displayBrandVersion,
  parseBrandIcon,
  validateBrandName,
  validateBrandVersion,
  type BrandIcon,
} from "../lib/branding";
import { brandingPreviewActive, brandingPreviewError, brandingPreviewScene } from "../lib/brandingPreview";
import { BrandIconUpload } from "./BrandIconUpload";
import { BrandMark } from "./BrandMark";

export function BrandingSettingsCard() {
  const { isAdmin } = useAuth();
  const { branding, brandingLoaded, saveBranding } = useSiteSettings();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [iconDraft, setIconDraft] = useState<BrandIcon | null>(null);
  const [versionDraft, setVersionDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const previewError = brandingPreviewActive() && typeof window !== "undefined"
    ? brandingPreviewError(brandingPreviewScene(window.location.search))
    : null;

  if (!isAdmin) return null;

  const name = nameDraft ?? branding.name;
  const icon = iconDraft ?? branding.icon;
  const version = versionDraft ?? branding.version;
  const versionBadge = displayBrandVersion(version);

  async function onSave() {
    const nameError = validateBrandName(name);
    if (nameError) {
      setSaved(false);
      setError(nameError);
      return;
    }
    const versionError = validateBrandVersion(version);
    if (versionError) {
      setSaved(false);
      setError(versionError);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await saveBranding({ name: name.trim(), icon: parseBrandIcon(icon), version: version.trim() });
      setNameDraft(null);
      setIconDraft(null);
      setVersionDraft(null);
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
        Name, icon, and optional version shown in the site header. The tab title and favicon use the name and icon. Every visitor can read these values. Only admins can change them.
      </p>

      <div className="flex items-center gap-2.5 mb-4">
        <BrandMark icon={icon} />
        <span style={{ fontFamily: "var(--font-sans)", fontWeight: 600, fontSize: "0.9375rem", color: "var(--foreground)" }}>
          {name.trim() || branding.name}
        </span>
        {versionBadge && (
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6875rem", color: "var(--muted-foreground)" }}>
            {versionBadge}
          </span>
        )}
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

      <label className="flex flex-col gap-1.5 mb-4">
        <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--foreground)" }}>
          Design system version
        </span>
        <input
          type="text"
          value={brandingLoaded ? version : ""}
          disabled={!brandingLoaded || busy}
          placeholder={brandingLoaded ? "Optional, e.g. 1.0" : "Loading…"}
          onChange={event => { setVersionDraft(event.target.value); setSaved(false); setError(null); }}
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
        <span style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--muted-foreground)" }}>
          Optional. Leave blank to hide the header badge. A leading v is shown once.
        </span>
      </label>

      <div className="mb-4">
        <p id="branding-icon-label" style={{ fontFamily: "var(--font-sans)", fontSize: "0.8125rem", fontWeight: 600, color: "var(--foreground)", margin: "0 0 8px" }}>
          Icon
        </p>
        <BrandIconUpload
          value={parseBrandIcon(icon)}
          labelledBy="branding-icon-label"
          disabled={!brandingLoaded || busy}
          previewError={previewError}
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
          Saved. The header, tab title, and favicon now use this branding.
        </p>
      )}
    </section>
  );
}
