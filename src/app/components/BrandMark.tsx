import {
  Aperture,
  Blocks,
  BookOpen,
  Box,
  Circle,
  Command,
  Component,
  Gem,
  Grid,
  Hexagon,
  Home,
  Layers,
  LayoutGrid,
  Palette,
  Sparkles,
  Square,
  Star,
  Triangle,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  DEFAULT_BRAND_ICON,
  type BrandIconId,
} from "../lib/branding";

export const BRAND_LUCIDE_ICONS: Record<Exclude<BrandIconId, "default">, LucideIcon> = {
  Layers,
  Grid,
  Box,
  Component,
  Palette,
  Sparkles,
  Star,
  Zap,
  Hexagon,
  Triangle,
  Circle,
  Square,
  Home,
  BookOpen,
  LayoutGrid,
  Blocks,
  Gem,
  Aperture,
  Command,
};

export function DefaultBrandGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" fill="var(--primary-foreground)" />
      <rect x="9" y="2" width="5" height="5" fill="var(--primary-foreground)" fillOpacity="0.7" />
      <rect x="2" y="9" width="5" height="5" fill="var(--primary-foreground)" fillOpacity="0.7" />
      <rect x="9" y="9" width="5" height="5" fill="var(--primary-foreground)" />
    </svg>
  );
}

export function BrandMark({
  icon,
  size = 28,
  glyphSize = 16,
}: {
  icon: BrandIconId;
  size?: number;
  glyphSize?: number;
}) {
  const Lucide = icon === DEFAULT_BRAND_ICON ? null : BRAND_LUCIDE_ICONS[icon];
  return (
    <div
      className="flex items-center justify-center shrink-0"
      data-brand-icon={icon}
      style={{
        width: size,
        height: size,
        background: "var(--primary)",
        borderRadius: "var(--radius)",
      }}
    >
      {Lucide ? <Lucide size={glyphSize} color="var(--primary-foreground)" aria-hidden="true" /> : <DefaultBrandGlyph size={glyphSize} />}
    </div>
  );
}
