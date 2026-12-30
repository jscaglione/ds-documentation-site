import { useId, useRef, useState, type CSSProperties } from "react";
import {
  brandIconPresetName,
  isUploadBrandIcon,
  parseBrandIcon,
  presetBrandIcon,
  type BrandIcon,
  type BrandIconId,
} from "../lib/branding";
import { BRAND_ICON_ACCEPT } from "../lib/brandingIconFile";
import {
  cleanupReplacedBrandIcon,
  replaceBrandIcon,
} from "../lib/brandingStorage";
import { brandingPreviewActive } from "../lib/brandingPreview";
import { BrandIconPicker } from "./BrandIconPicker";
import { BrandMark } from "./BrandMark";

export function BrandIconUpload({
  value,
  onChange,
  labelledBy,
  disabled = false,
  previewError = null,
}: {
  value: BrandIcon;
  onChange: (icon: BrandIcon) => void;
  labelledBy?: string;
  disabled?: boolean;
  previewError?: string | null;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const parsed = parseBrandIcon(value);
  const uploaded = isUploadBrandIcon(parsed);
  const presetValue = uploaded ? null : parsed.name;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(previewError);
  const [warning, setWarning] = useState<string | null>(null);
  const shownError = error ?? previewError;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      if (brandingPreviewActive()) {
        throw new Error("Preview mode does not upload files.");
      }
      const next = await replaceBrandIcon(file, parsed);
      onChange(next.icon);
      setWarning(next.warning);
      if (next.previousPath && next.previousPath !== next.icon.path) {
        await cleanupReplacedBrandIcon(next.previousPath, next.icon);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload the icon.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onRemove() {
    if (!uploaded) return;
    const fallback = presetBrandIcon(brandIconPresetName(parsed));
    onChange(fallback);
    setError(null);
    setWarning(null);
    if (!brandingPreviewActive()) {
      await cleanupReplacedBrandIcon(parsed.path, fallback);
    }
  }

  function onPreset(name: BrandIconId) {
    const next = presetBrandIcon(name);
    onChange(next);
    setError(null);
    setWarning(null);
    if (uploaded && !brandingPreviewActive()) {
      void cleanupReplacedBrandIcon(parsed.path, next);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-brand-icon-upload="">
      <BrandIconPicker
        value={presetValue}
        labelledBy={labelledBy}
        onChange={onPreset}
      />

      <div>
        <label htmlFor={inputId} style={labelStyle}>
          Upload a custom icon
        </label>
        <p id={`${inputId}-help`} style={helpStyle}>
          PNG, JPEG, or WebP, up to 512 KB. SVG files are converted to PNG. Use at least 64×64 pixels. A square image of 256×256 or larger works best.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={BRAND_ICON_ACCEPT}
          disabled={disabled || busy}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? `${inputId}-error` : `${inputId}-help`}
          onChange={event => { void onFile(event.target.files?.[0]); }}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.8125rem",
            color: "var(--foreground)",
            width: "100%",
          }}
        />
      </div>

      {uploaded && (
        <div
          data-brand-upload-preview=""
          className="flex items-center gap-3"
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "10px 12px",
            background: "var(--muted)",
          }}
        >
          <BrandMark icon={parsed} />
          <div className="flex-1 min-w-0">
            <p style={{ ...labelStyle, margin: 0 }}>Uploaded icon</p>
            <p style={helpStyle}>
              {parsed.width && parsed.height ? `${parsed.width}×${parsed.height}` : "Custom image"}
            </p>
          </div>
          <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled || busy} style={quietButton}>
            Replace
          </button>
          <button type="button" onClick={() => void onRemove()} disabled={disabled || busy} style={quietButton}>
            Remove
          </button>
        </div>
      )}

      {busy && (
        <p style={helpStyle}>Uploading…</p>
      )}
      {warning && !shownError && (
        <p style={{ ...helpStyle, color: "var(--warning-foreground)" }}>{warning}</p>
      )}
      {shownError && (
        <p id={`${inputId}-error`} role="alert" style={{ fontFamily: "var(--font-sans)", fontSize: "0.75rem", color: "var(--danger-foreground)", margin: 0 }}>
          {shownError}
        </p>
      )}
    </div>
  );
}

const labelStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.8125rem",
  fontWeight: 600,
  color: "var(--foreground)",
  display: "block",
  marginBottom: 6,
};

const helpStyle: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  color: "var(--muted-foreground)",
  margin: "0 0 8px",
  lineHeight: 1.5,
};

const quietButton: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: "0.75rem",
  fontWeight: 500,
  color: "var(--foreground)",
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: "7px 12px",
  cursor: "pointer",
};
