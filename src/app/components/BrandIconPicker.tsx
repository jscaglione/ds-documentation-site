import { BRAND_ICON_IDS, DEFAULT_BRAND_ICON, type BrandIconId } from "../lib/branding";
import { BrandMark } from "./BrandMark";

export function BrandIconPicker({
  value,
  onChange,
  labelledBy,
}: {
  value: BrandIconId | null;
  onChange: (icon: BrandIconId) => void;
  labelledBy?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : "Design system icon"}
      className="flex flex-wrap gap-2"
    >
      {BRAND_ICON_IDS.map(icon => {
        const selected = value === icon;
        const label = icon === DEFAULT_BRAND_ICON ? "Default mark" : icon;
        return (
          <button
            key={icon}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            onClick={() => onChange(icon)}
            className="flex items-center justify-center"
            style={{
              width: 40,
              height: 40,
              padding: 0,
              borderRadius: "var(--radius)",
              border: selected ? "1px solid var(--primary)" : "1px solid var(--border)",
              background: selected ? "color-mix(in srgb, var(--primary) 10%, var(--card))" : "var(--card)",
              cursor: "pointer",
            }}
          >
            <BrandMark icon={icon} size={28} glyphSize={16} />
          </button>
        );
      })}
    </div>
  );
}
