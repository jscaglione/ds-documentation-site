import { brandIconDimensionError } from "./brandingIconFile";
import { isSetupPreviewRequest } from "./workspaceSetup";
import {
  parseBrandIcon,
  presetBrandIcon,
  setPreviewBrandIconUrl,
  type Branding,
} from "./branding";

export type BrandingPreviewScene = "header" | "wide" | "admin" | "error" | "wizard";

const SCENES = new Set<BrandingPreviewScene>(["header", "wide", "admin", "error", "wizard"]);

/** Same host rule as the setup wizard preview: localhost or Vite dev only. */
export function isBrandingPreviewRequest(search: string, hostname: string, isDev: boolean): boolean {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (params.get("brandingPreview") !== "1") return false;
  if (isDev) return true;
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export function brandingPreviewScene(search: string): BrandingPreviewScene {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const scene = params.get("brandingPreviewScene");
  return scene && SCENES.has(scene as BrandingPreviewScene) ? scene as BrandingPreviewScene : "header";
}

export function brandingPreviewActive(): boolean {
  if (typeof window === "undefined") return false;
  return isBrandingPreviewRequest(window.location.search, window.location.hostname, import.meta.env.DEV);
}

const SQUARE_PATH = "icon/preview-square.png";
const WIDE_PATH = "icon/preview-wide.png";

/** Solid preview marks so screenshots do not need Storage. */
const SQUARE_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAAD+klEQVR4nO3d200bURRA0RC5CHqAHqB0iqAHKCMfSMgSRLGx7yPeaxUA19LZc2bQyNw9PL39gqrfqw8AKwmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQdlh9gL96fblffQSu6fH5ffURvnG31ZfjGvqIfWLYJQCjH7RDBusDMPpxazNYGYDR59OqDJb9Fcj0c2zVPKwJwPTz1ZKpmH0LZPT5p5m3Q1M3gOnnFDPnZF4App/TTZsWr0KQNikAl3/ONWdmZgRg+vmZCZMzPADTzyVGz49nANLGBuDyz+WGTpENQNrAAFz+uZZxs2QDkDYqAJd/rmvQRNkApAmANAGQNiQADwCMMGKubADSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGn7/o+wE+3wX0ZOdNa7XLf6uXZjA5AmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYC0w+oDXOr15X71EYa41c+1GxuANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGn//evQj8/vq49wqrPecL7Vz7UbG4A0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkCYA0AZAmANIEQJoASBMAaQIgTQCkHVYf4FKvL/erjzDErX6u3dgApAmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDShgTw+Pw+4scSN2KubADSBECaAEgbFYDHAK5r0ETZAKQNDMAS4FrGzZINQNrYACwBLjd0imwA0oYHYAlwidHzM2MDaICfmTA5k26BNMC55syMZwDS5gVgCXC6adMydQNogFPMnJO7h6e3ab/sk29+5VvzL5FrngGsAr5aMhXLHoI1wLFV87DmFuiY26G4tZfC9QF8kEHQDncBuwTwQQYRO4z+h70COCaGG7PP0B/bNwCYwKsQpAmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGkCIE0ApAmANAGQJgDSBECaAEgTAGkCIE0ApAmAtD/P4Yd76wR7ZgAAAABJRU5ErkJggg==";
const WIDE_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAACACAIAAADyNUZcAAACm0lEQVR4nO3dQVajQBRA0U6fxL3ignCvjpw5pyhCed69CwBG//Er0Txe+/YPgJ7/dz8AAPcQAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiHpedN3vbb/oygBBH1+f06/5eO3bxMuZ+wCXmliCaQEw+gHeZkoG5nwGYPoDvNOUqXt2AzD6AW50ZhU4tQGY/gD3OjOHfQ0UIGo8AF7/AVYwPI0HA2D6A6xjbCY7AgKIGgmA13+A1QxMZhsAQJQAAEQdDoDzH4A1HZ3PNgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIh63nXjKT9pP9ehv6Je8Pm5l/+Swp9jAwCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAKAEAiBIAgCgBAIgSAIAoAQCIEgCAqOddN/7e9rtuPcVff34AGwBAlAAARAkAQJQAAEQJAECUAABECQBAlAAARAkAQJQAAEQdDsDH1+cVzwHASUfnsw0AIEoAAKJGAuAUCGA1A5PZBgAQNRgASwDAOsZm8vgGoAEAKxiexo6AAKJOBcASAHCvM3P48dq380/gB3IB3uz8K/icIyCrAMA7TZm6czaAX1YBgEtNfOGeHIBfSgAw0RUHLVcFAIDF+RooQJQAAEQJAECUAABECQBAlAAARAkAQJQAAEQJAECUAABECQBAlAAARAkAQJQAAEQJAECUAABECQBAlAAARAkAQJQAAEQJAECUAABE/QCCB0wRjcSWZwAAAABJRU5ErkJggg==";

export function installBrandingPreviewAssets(): void {
  setPreviewBrandIconUrl(SQUARE_PATH, SQUARE_PNG);
  setPreviewBrandIconUrl(WIDE_PATH, WIDE_PNG);
}

export function brandingPreviewState(scene: BrandingPreviewScene): Branding {
  installBrandingPreviewAssets();
  if (scene === "wide") {
    return {
      name: "Northstar",
      icon: parseBrandIcon({
        type: "upload",
        path: WIDE_PATH,
        width: 512,
        height: 128,
        mime: "image/png",
        updatedAt: "preview-wide",
        fallbackPreset: "Gem",
      }),
      version: "1.0",
    };
  }
  if (scene === "admin" || scene === "error" || scene === "wizard" || scene === "header") {
    return {
      name: "Northstar",
      icon: parseBrandIcon({
        type: "upload",
        path: SQUARE_PATH,
        width: 256,
        height: 256,
        mime: "image/png",
        updatedAt: "preview-square",
        fallbackPreset: "Layers",
      }),
      version: "1.0",
    };
  }
  return { name: "Northstar", icon: presetBrandIcon("Layers"), version: "1.0" };
}

export function brandingPreviewError(scene: BrandingPreviewScene): string | null {
  return scene === "error" ? brandIconDimensionError(32, 32) : null;
}

/** Reuse the wizard preview host check so a public host cannot open this. */
export function brandingPreviewAllowedLikeSetup(search: string, hostname: string, isDev: boolean): boolean {
  return isBrandingPreviewRequest(search, hostname, isDev) || isSetupPreviewRequest(search, hostname, isDev);
}
