import { useState } from "react";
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
  BRAND_MARK_SIZE,
  BRAND_UPLOAD_MAX_WIDTH,
  BRAND_UPLOAD_MAX_WIDTH_MOBILE,
  DEFAULT_BRAND_ICON,
  brandingIconPublicUrl,
  parseBrandIcon,
  type BrandIcon,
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
  size = BRAND_MARK_SIZE,
  glyphSize = 16,
}: {
  icon: BrandIcon | BrandIconId;
  size?: number;
  glyphSize?: number;
}) {
  const parsed = parseBrandIcon(icon);
  if (parsed.type === "upload") {
    return <UploadedBrandMark icon={parsed} size={size} glyphSize={glyphSize} />;
  }
  return <PresetBrandMark icon={parsed.name} size={size} glyphSize={glyphSize} />;
}

function PresetBrandMark({
  icon,
  size,
  glyphSize,
}: {
  icon: BrandIconId;
  size: number;
  glyphSize: number;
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

function UploadedBrandMark({
  icon,
  size,
  glyphSize,
}: {
  icon: Extract<BrandIcon, { type: "upload" }>;
  size: number;
  glyphSize: number;
}) {
  const [failed, setFailed] = useState(false);
  const src = brandingIconPublicUrl(icon);
  if (failed || !src) {
    return <PresetBrandMark icon={DEFAULT_BRAND_ICON} size={size} glyphSize={glyphSize} />;
  }
  const aspect = icon.width && icon.height ? icon.width / icon.height : 1;
  const maxWidth = `min(${BRAND_UPLOAD_MAX_WIDTH}px, ${BRAND_UPLOAD_MAX_WIDTH_MOBILE}px + 8vw)`;
  return (
    <img
      src={src}
      alt=""
      data-brand-icon="upload"
      data-brand-upload=""
      height={size}
      onError={() => setFailed(true)}
      className="shrink-0"
      style={{
        height: size,
        width: "auto",
        maxWidth,
        aspectRatio: Number.isFinite(aspect) ? String(aspect) : undefined,
        objectFit: "contain",
        display: "block",
      }}
    />
  );
}
