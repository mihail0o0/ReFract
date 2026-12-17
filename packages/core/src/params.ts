import { configToParams, type GlassConfig } from './config.ts';

/** Rendering tier. `full` = SVG refraction (Chromium), `fallback` = CSS-only fallback. */
export type Tier = 'full' | 'fallback';
export type Theme = 'light' | 'dark';

/**
 * Every visual knob of the glass. All lengths are CSS px.
 * The bench exposes each of these as a slider (see PARAM_SCHEMA).
 */
export interface GlassParams {
  /** Width of the curved edge zone where light bends. */
  bezel: number;
  /** Max sideways displacement at the edge (refraction strength). Positive bends inward (magnifies). */
  refraction: number;
  /** Bend falloff exponent: displacement ∝ (1 − depth/bezel)^profile. Apple ≈ 2.4; higher hugs the rim. */
  profile: number;
  /** Chromatic dispersion: how much R/B channels refract differently from G (0–1). */
  chromatic: number;
  /** Backdrop blur radius. */
  blur: number;
  /** Backdrop saturation multiplier (1 = unchanged). */
  saturation: number;
  /** Backdrop brightness multiplier (1 = unchanged). */
  brightness: number;
  /** Specular rim highlight strength (0–1). */
  rim: number;
  /** Light direction for the rim, degrees (0 = from top, clockwise). */
  rimAngle: number;
  /** Rim falloff: higher = crisper highlight line. */
  rimSharpness: number;
  /** Width of the rim line, px. */
  rimWidth: number;
  /** Rim colour: 0 = the backdrop's own colour (vivid), 1 = pure white. */
  rimWhite: number;
  /** 0 = rim equally bright all round (Apple default), 1 = only where it faces the light. */
  rimDirection: number;
  /** Optional soft white inner glow along the edge (0–1). Apple has none; off by default. */
  glow: number;
  /** Colour wash over the glass (any CSS colour), or null. */
  tint: string | null;
  /** Opacity of the tint wash (0–1). */
  tintAmount: number;
  /**
   * Gloss: a soft highlight band inside the curved edge, bright on the side
   * facing the light (rimAngle) and weaker opposite it, like a glass bead.
   * Apple uses it on Control Center buttons. 0 = off.
   */
  gloss: number;
  /**
   * Fallback tier only (0–1): extra frost along the edge facing away from the
   * light. Stands in for the bend, which there pulls the glass's own content
   * over whatever sits under that edge (e.g. a line of text). 0 = off.
   */
  farFrost: number;
  /**
   * Contrast outline (0–1): a thin line inside the edge, dark on light glass and
   * light on dark glass. Set by the "increase contrast" accessibility setting.
   */
  outline: number;
  /**
   * Ambient colour (0–1): mixes in a very wide blur of the backdrop so the
   * glass carries the average colour around it, as Apple's dark glass does.
   */
  ambient: number;
  /** Drop shadow opacity (0–1). */
  shadowOpacity: number;
  /** Drop shadow softness (CSS blur radius, px). */
  shadowBlur: number;
  /** Drop shadow vertical offset, px. */
  shadowY: number;
}

/**
 * Options for attach(). The public settings (GlassConfig: blur, bend, edge,
 * rim, gloss, dispersion, shadow, light) are what designers use; `params`
 * reaches the raw internal tuning values and is for the bench / power users.
 */
import type { AccessibilityPrefs } from './accessibility.ts';

export interface AttachOptions extends GlassConfig {
  /** Named look to start from; settings override it. Default `panel`. */
  preset?: PresetName;
  /** Colour wash over the glass (any CSS colour). */
  tint?: string | null;
  tier?: Tier;
  theme?: Theme;
  /**
   * If the element's corners are smoothed by something else (a squircle helper,
   * Figma-style smoothing 0–1, iOS ≈ 0.6), say so here so the bend follows that
   * outline. ReFract never changes the element's shape itself.
   */
  cornerSmoothing?: number;
  /**
   * The designer's corner radius in px, when the element's own border-radius
   * no longer says it (a corner helper may restyle it). Read from CSS if omitted.
   */
  cornerRadius?: number;
  /** Advanced: raw internal params, applied after the preset and before the public settings. */
  params?: Partial<GlassParams>;
  /**
   * Accessibility. By default the visitor's system settings are followed
   * (reduced transparency, increased contrast, reduced motion); set a value
   * here only to force one on or off, e.g. for testing.
   */
  accessibility?: AccessibilityPrefs;
}

export const DEFAULT_PARAMS: Readonly<GlassParams> = {
  bezel: 16,
  refraction: 6,
  profile: 3,
  chromatic: 0.15,
  blur: 2,
  saturation: 1.5,
  brightness: 1.05,
  rim: 0.6,
  rimAngle: -45,
  rimSharpness: 1,
  rimWidth: 1,
  rimWhite: 0.6,
  rimDirection: 0,
  glow: 0,
  tint: null,
  tintAmount: 0.12,
  gloss: 0,
  farFrost: 0,
  outline: 0,
  ambient: 0,
  // Measured on Apple's regular glass: ~6–7% darker just below, gone by ~35pt.
  shadowOpacity: 0.12,
  shadowBlur: 32,
  shadowY: 4,
};

export interface ParamSpec {
  key: keyof GlassParams;
  label: string;
  min: number;
  max: number;
  step: number;
  group: 'optics' | 'surface';
}

/** Numeric parameter ranges, used by tuning UIs. */
export const PARAM_SCHEMA: readonly ParamSpec[] = [
  { key: 'bezel', label: 'Bezel width', min: 0, max: 60, step: 0.5, group: 'optics' },
  { key: 'refraction', label: 'Refraction', min: 0, max: 60, step: 0.25, group: 'optics' },
  { key: 'profile', label: 'Bend falloff', min: 0.5, max: 8, step: 0.1, group: 'optics' },
  { key: 'chromatic', label: 'Chromatic', min: 0, max: 1, step: 0.01, group: 'optics' },
  { key: 'blur', label: 'Blur', min: 0, max: 30, step: 0.25, group: 'optics' },
  { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.01, group: 'optics' },
  { key: 'brightness', label: 'Brightness', min: 0.5, max: 1.5, step: 0.01, group: 'optics' },
  { key: 'rim', label: 'Rim', min: 0, max: 1.5, step: 0.01, group: 'surface' },
  { key: 'rimAngle', label: 'Rim angle', min: -180, max: 180, step: 1, group: 'surface' },
  { key: 'rimSharpness', label: 'Rim falloff', min: 0.3, max: 6, step: 0.1, group: 'surface' },
  { key: 'rimWidth', label: 'Rim width', min: 0.25, max: 4, step: 0.05, group: 'surface' },
  { key: 'rimWhite', label: 'Rim whiteness', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'rimDirection', label: 'Rim direction', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'glow', label: 'Inner glow', min: 0, max: 2.5, step: 0.01, group: 'surface' },
  { key: 'gloss', label: 'Gloss', min: 0, max: 1.5, step: 0.01, group: 'surface' },
  { key: 'outline', label: 'Contrast outline', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'farFrost', label: 'Far-side frost (fallback)', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'ambient', label: 'Ambient colour', min: 0, max: 1, step: 0.01, group: 'optics' },
  { key: 'tintAmount', label: 'Tint amount', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'shadowOpacity', label: 'Shadow opacity', min: 0, max: 0.4, step: 0.005, group: 'surface' },
  { key: 'shadowBlur', label: 'Shadow softness', min: 0, max: 80, step: 0.5, group: 'surface' },
  { key: 'shadowY', label: 'Shadow offset', min: -10, max: 20, step: 0.25, group: 'surface' },
];

/** A named look: params for light and dark themes. Plain data, framework-agnostic. */
export interface Preset {
  light: Partial<GlassParams>;
  dark: Partial<GlassParams>;
  /**
   * Adjustments used only in the fallback tier (no refraction, CSS only),
   * tuned separately on the bench so that tier still reads like Apple's glass.
   */
  fallback?: { light?: Partial<GlassParams>; dark?: Partial<GlassParams> };
}

// Regular glass, tuned on the bench against Apple's `.glassEffect(.regular)`.
const REGULAR_LIGHT: Partial<GlassParams> = {
  bezel: 20, refraction: 38, profile: 2.4, chromatic: 0.05, blur: 6, saturation: 1.8, brightness: 1.05,
  rim: 0.45, rimAngle: 0, rimSharpness: 1.5, rimWidth: 1.5, rimWhite: 0.8, rimDirection: 0,
  glow: 0, tintAmount: 0.7, shadowOpacity: 0.12, shadowBlur: 32, shadowY: 4,
};
// Dark: the backdrop dimmed (not greyed) plus a wide ambient colour wash, so it
// reads warm over colourful content like Apple's. Tuned on the bench (81 → 88).
const REGULAR_DARK: Partial<GlassParams> = {
  ...REGULAR_LIGHT, saturation: 1.3, brightness: 0.6, rim: 0.5, rimSharpness: 2.1, rimWhite: 0.7,
  tintAmount: 0.4, ambient: 0.4, shadowOpacity: 0.2,
};
// Fallback tier (CSS only, no bending), tuned on the bench separately: a
// stronger white rim and a soft white band inside the edge stand in for the
// bent edge zone; dark gets more colour through (84 vs 80 before tuning).
// farFrost covers text under the edge away from the light (owner's report).
const REGULAR_FALLBACK: Preset['fallback'] = {
  light: { saturation: 1.5, brightness: 0.95, rim: 1.05, rimWidth: 0.75, glow: 1, farFrost: 0.9 },
  dark: { blur: 8, saturation: 2.1, brightness: 0.7, rim: 0.35, rimWidth: 0.75, glow: 0.35, tintAmount: 0.67, farFrost: 0.9 },
};
const REGULAR: Preset = { light: REGULAR_LIGHT, dark: REGULAR_DARK, fallback: REGULAR_FALLBACK };

// Clear glass (`.glassEffect(.clear)`): nearly no frosting, no shadow.
const CLEAR_LIGHT: Partial<GlassParams> = {
  bezel: 20, refraction: 38, profile: 2.4, chromatic: 0.05, blur: 2, saturation: 0.8, brightness: 1.15,
  rim: 0.5, rimAngle: 0, rimSharpness: 1, rimWidth: 1, rimWhite: 0.6, rimDirection: 0,
  glow: 0, tintAmount: 0, shadowOpacity: 0,
};

// Control Center look: clear, whole-shape lens, light from top-left, glossy bead edge.
const CONTROL_BASE: Partial<GlassParams> = {
  blur: 1.5, saturation: 1.3, brightness: 1.08, tintAmount: 0.08, chromatic: 0.15,
  rim: 1.4, rimWidth: 1.5, rimWhite: 0.85, rimDirection: 0.75, rimAngle: -40, rimSharpness: 1.2,
  shadowOpacity: 0.1, shadowBlur: 24, shadowY: 4, glow: 0.15,
};
const CONTROL_DARK_EXTRA: Partial<GlassParams> = { brightness: 0.95, rimWhite: 0.5, tintAmount: 0.25, shadowOpacity: 0.18 };

function themed(light: Partial<GlassParams>, darkExtra: Partial<GlassParams>): Preset {
  return { light, dark: { ...light, ...darkExtra } };
}

export const PRESETS = {
  /** Default: regular glass for panels, navs, modals. */
  panel: REGULAR,
  /** Same glass as panel; the capsule shape comes from the element's own radius. */
  pill: REGULAR,
  card: REGULAR,
  /** Clear glass over rich imagery. */
  clear: {
    light: CLEAR_LIGHT,
    dark: { ...CLEAR_LIGHT, brightness: 0.9, rimWhite: 0.3, tintAmount: 0.1 },
    // Fallback: a strong white edge band hides what crosses the edge, like the bend does.
    fallback: { light: { rim: 1.1, glow: 2, gloss: 0.3, farFrost: 0.9 }, dark: { rim: 1.1, glow: 2, gloss: 0.3, farFrost: 0.9 } },
  },
  /** Control Center module: large clear tile with a deep lens edge. */
  control: themed({ ...CONTROL_BASE, bezel: 28, refraction: 22, profile: 2.5, gloss: 0.35 }, CONTROL_DARK_EXTRA),
  /** Dock / toolbar: control glass, slimmer edge. */
  dock: themed({ ...CONTROL_BASE, bezel: 22, refraction: 16, profile: 2.5, gloss: 0.3 }, CONTROL_DARK_EXTRA),
  /** Round glossy button: the whole shape is lens (bezel is clamped to half the size). */
  button: themed({ ...CONTROL_BASE, bezel: 999, refraction: 22, profile: 2, gloss: 0.45 }, CONTROL_DARK_EXTRA),
} satisfies Record<string, Preset>;

export type PresetName = keyof typeof PRESETS;

export function isPresetName(name: string): name is PresetName {
  return Object.prototype.hasOwnProperty.call(PRESETS, name);
}

/**
 * Final params: defaults ← preset (for the theme; plus its fallback adjustments in the
 * fallback tier) ← raw `params` ← public settings ← tint.
 * With no preset, the `panel` preset is used.
 */
export function resolveParams(options: AttachOptions, theme: Theme = options.theme ?? 'light'): GlassParams {
  const preset: Preset = PRESETS[options.preset ?? 'panel'];
  const fallback = options.tier === 'fallback' ? preset.fallback?.[theme] : undefined;
  const out: GlassParams = { ...DEFAULT_PARAMS, ...preset[theme], ...fallback };
  const layers: Partial<GlassParams>[] = [options.params ?? {}, configToParams(options)];
  if (options.tint !== undefined) layers.push({ tint: options.tint });
  for (const layer of layers) {
    for (const key of Object.keys(DEFAULT_PARAMS) as (keyof GlassParams)[]) {
      const v = layer[key];
      if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
    }
  }
  return out;
}
