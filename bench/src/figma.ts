/**
 * Figma glass → ReFract. Converts the settings of Figma's Glass effect (plus the
 * frame's fill and corners) into ReFract options, and finds the glass in a pair
 * of Figma exports. Used by the Figma comparison page and the automatic Figma
 * test; the future Figma plugin will build on it. Pure: no DOM, no Node.
 */
import { normalizeConfigValue, type AttachOptions, type ConfigKey, type GlassParams } from '@remenex/refract-core';

/** Figma's Glass effect panel, plus the frame's fill and corners. */
export interface FigmaGlass {
  /** Light angle in degrees, as Figma shows it (default -45). */
  lightAngle: number;
  /** Light intensity, 0–1 or 0–100 % (default 80 %). */
  lightIntensity: number;
  /** Refraction, 0–1 or 0–100 %. */
  refraction: number;
  /** Depth, as Figma shows it. */
  depth: number;
  /** Dispersion (rainbow fringe), 0–1 or 0–100 %. */
  dispersion: number;
  /** Frost: background blur radius, as Figma shows it. */
  frost: number;
  /** Splay (spread of the light), 0–1 or 0–100 %. Recorded; not mapped yet. */
  splay?: number;
  /** Frame fill colour (hex), if any. */
  fill?: string;
  /** Frame fill opacity, 0–1 or 0–100 %. 0 or missing = no fill. */
  fillOpacity?: number;
  /** Frame corner radius in Figma units (= CSS px). */
  cornerRadius: number;
  /** Figma corner smoothing, 0–1 or 0–100 % (iOS ≈ 60 %). */
  cornerSmoothing?: number;
}

/** One test case: Figma's settings, the export scale, and optionally where the glass is. */
export interface FigmaCase {
  /** Short description shown in reports. */
  title?: string;
  /** Export scale of both PNGs (Figma "2x" = 2). Default 2. */
  scale?: number;
  /** Glass frame position/size in Figma units. Found automatically if omitted. */
  box?: Box;
  glass: FigmaGlass;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How Figma's numbers turn into ours, calibrated on the Figma cases in
 * bench/figma/ (office case: 84 → 92). Re-run `pnpm figma` as cases are added.
 */
export const FIGMA_MAP = {
  /** Added to Figma's light angle to get ours (both: −45 = top-left). */
  angleOffset: 0,
  /** Our rim (0–1) per unit of Figma light intensity. */
  rimPerIntensity: 0.4,
  /** Our bend (0–1) per unit of Figma refraction. */
  bendPerRefraction: 1.1,
  /** Our edge width (px) per unit of Figma depth. */
  edgePerDepth: 0.7,
  /** Our dispersion per unit of Figma dispersion. */
  dispersionPerDispersion: 0.1,
  /** Our blur (px) per unit of Figma frost (Figma blur radii are about twice CSS blur). */
  blurPerFrost: 0.5,
  /** Backdrop colour handling: Figma's glass does not boost colour or light. */
  saturation: 1,
  brightness: 1,
  /** Figma's fill reads darker than its colour: a white 40 % fill mixes in
   * rgb ≈ 217, not 255 (measured on the office case). Fill RGB is scaled by this. */
  fillShade: 0.85,
};
export type FigmaMap = typeof FIGMA_MAP;

/** A hex colour with its RGB scaled by k (0–1), as #rrggbb. Unreadable colours pass through. */
export function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return '#' + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
}

/** 0–1 from either 0–1 or 0–100 (%). */
export function unit(v: number | undefined): number {
  if (v === undefined || !Number.isFinite(v)) return 0;
  const u = v > 1 ? v / 100 : v;
  return Math.min(1, Math.max(0, u));
}

const cfg = (key: ConfigKey, v: number): number => normalizeConfigValue(key, v) ?? 0;

/** ReFract options for a Figma glass. Public settings where they exist, so they read as attributes. */
export function figmaToOptions(g: FigmaGlass, map: FigmaMap = FIGMA_MAP): AttachOptions {
  const fillOpacity = g.fill ? unit(g.fillOpacity ?? 1) : 0;
  const params: Partial<GlassParams> = {
    saturation: map.saturation,
    brightness: map.brightness,
    tintAmount: fillOpacity,
    gloss: 0,
    glow: 0,
    ambient: 0,
  };
  return {
    // Figma's glass has no frost colour of its own: start from clear glass.
    preset: 'clear',
    theme: 'light',
    light: cfg('light', g.lightAngle + map.angleOffset),
    rim: cfg('rim', unit(g.lightIntensity) * map.rimPerIntensity),
    bend: cfg('bend', unit(g.refraction) * map.bendPerRefraction),
    edge: cfg('edge', g.depth * map.edgePerDepth),
    dispersion: cfg('dispersion', unit(g.dispersion) * map.dispersionPerDispersion),
    blur: cfg('blur', g.frost * map.blurPerFrost),
    shadow: 0,
    tint: fillOpacity > 0 ? shade(g.fill!, map.fillShade) : null,
    cornerRadius: g.cornerRadius,
    cornerSmoothing: unit(g.cornerSmoothing),
    params,
  };
}

/** The ReFract attributes for a Figma glass (what a designer would type in Webflow). */
export function figmaToAttributes(g: FigmaGlass, map: FigmaMap = FIGMA_MAP): string[] {
  const o = figmaToOptions(g, map);
  const out = ['rmx-refract="clear"'];
  for (const k of ['blur', 'bend', 'edge', 'rim', 'dispersion', 'light'] as const) {
    out.push(`rmx-refract-${k}="${o[k]}"`);
  }
  if (o.tint) out.push(`rmx-refract-tint="${o.tint}"`);
  return out;
}

export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/**
 * Where the glass is: the bounding box of the pixels that differ between the
 * export with the glass and the background-only export, in Figma units.
 * Stray pixels (noise, anti-aliasing) are ignored by requiring each kept row
 * and column to differ along a fair stretch.
 */
export function findGlassBox(bg: Pixels, glass: Pixels, scale: number): Box | null {
  if (bg.width !== glass.width || bg.height !== glass.height) return null;
  const { width: w, height: h } = bg;
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d =
        Math.abs(bg.data[i]! - glass.data[i]!) +
        Math.abs(bg.data[i + 1]! - glass.data[i + 1]!) +
        Math.abs(bg.data[i + 2]! - glass.data[i + 2]!);
      if (d > 18) {
        rows[y]!++;
        cols[x]!++;
      }
    }
  }
  const minRow = Math.max(3, w * 0.01);
  const minCol = Math.max(3, h * 0.01);
  let top = rows.findIndex((n) => n >= minRow);
  if (top < 0) return null;
  let bottom = h - 1;
  while (bottom > top && rows[bottom]! < minRow) bottom--;
  let left = cols.findIndex((n) => n >= minCol);
  let right = w - 1;
  while (right > left && cols[right]! < minCol) right--;
  if (left < 0) return null;
  const snap = (v: number): number => Math.round((v / scale) * 2) / 2;
  return { x: snap(left), y: snap(top), width: snap(right + 1) - snap(left), height: snap(bottom + 1) - snap(top) };
}
