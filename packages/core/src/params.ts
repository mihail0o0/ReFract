/** Rendering tier. `full` = SVG refraction (Chromium), `lite` = CSS-only fallback. */
export type Tier = 'full' | 'lite';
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
  /** Surface curvature exponent: 2 = round bead, higher = flatter top with sharper edge. */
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
  /** Drop shadow opacity (0–1). */
  shadowOpacity: number;
  /** Drop shadow softness (CSS blur radius, px). */
  shadowBlur: number;
  /** Drop shadow vertical offset, px. */
  shadowY: number;
}

export interface AttachOptions extends Partial<GlassParams> {
  tier?: Tier;
  theme?: Theme;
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
  { key: 'refraction', label: 'Refraction', min: 0, max: 16, step: 0.25, group: 'optics' },
  { key: 'profile', label: 'Surface profile', min: 1.2, max: 8, step: 0.1, group: 'optics' },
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
  { key: 'glow', label: 'Inner glow', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'tintAmount', label: 'Tint amount', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'shadowOpacity', label: 'Shadow opacity', min: 0, max: 0.4, step: 0.005, group: 'surface' },
  { key: 'shadowBlur', label: 'Shadow softness', min: 0, max: 80, step: 0.5, group: 'surface' },
  { key: 'shadowY', label: 'Shadow offset', min: -10, max: 20, step: 0.25, group: 'surface' },
];

export function resolveParams(options: AttachOptions): GlassParams {
  const out: GlassParams = { ...DEFAULT_PARAMS };
  for (const key of Object.keys(DEFAULT_PARAMS) as (keyof GlassParams)[]) {
    const v = options[key];
    if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
  }
  return out;
}
