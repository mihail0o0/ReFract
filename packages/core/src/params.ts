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
  /** Soft inner glow along the edge (0–1). */
  glow: number;
  /** Colour wash over the glass (any CSS colour), or null. */
  tint: string | null;
  /** Opacity of the tint wash (0–1). */
  tintAmount: number;
  /** Drop shadow strength (0–1). */
  shadow: number;
}

export interface AttachOptions extends Partial<GlassParams> {
  tier?: Tier;
  theme?: Theme;
}

export const DEFAULT_PARAMS: Readonly<GlassParams> = {
  bezel: 18,
  refraction: 14,
  profile: 3,
  chromatic: 0.15,
  blur: 2,
  saturation: 1.5,
  brightness: 1.05,
  rim: 0.6,
  rimAngle: -45,
  rimSharpness: 2,
  rimWidth: 1.5,
  rimWhite: 0.5,
  glow: 0.25,
  tint: null,
  tintAmount: 0.12,
  shadow: 0.2,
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
  { key: 'refraction', label: 'Refraction', min: -40, max: 60, step: 0.5, group: 'optics' },
  { key: 'profile', label: 'Surface profile', min: 1.2, max: 8, step: 0.1, group: 'optics' },
  { key: 'chromatic', label: 'Chromatic', min: 0, max: 1, step: 0.01, group: 'optics' },
  { key: 'blur', label: 'Blur', min: 0, max: 30, step: 0.25, group: 'optics' },
  { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.01, group: 'optics' },
  { key: 'brightness', label: 'Brightness', min: 0.5, max: 1.5, step: 0.01, group: 'optics' },
  { key: 'rim', label: 'Rim', min: 0, max: 1.5, step: 0.01, group: 'surface' },
  { key: 'rimAngle', label: 'Rim angle', min: -180, max: 180, step: 1, group: 'surface' },
  { key: 'rimSharpness', label: 'Rim sharpness', min: 0.5, max: 12, step: 0.1, group: 'surface' },
  { key: 'rimWidth', label: 'Rim width', min: 0.25, max: 8, step: 0.05, group: 'surface' },
  { key: 'rimWhite', label: 'Rim whiteness', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'glow', label: 'Inner glow', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'tintAmount', label: 'Tint amount', min: 0, max: 1, step: 0.01, group: 'surface' },
  { key: 'shadow', label: 'Shadow', min: 0, max: 1, step: 0.01, group: 'surface' },
];

export function resolveParams(options: AttachOptions): GlassParams {
  const out: GlassParams = { ...DEFAULT_PARAMS };
  for (const key of Object.keys(DEFAULT_PARAMS) as (keyof GlassParams)[]) {
    const v = options[key];
    if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
  }
  return out;
}
