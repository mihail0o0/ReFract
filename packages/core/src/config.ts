/**
 * The public, designer-facing settings. Each maps onto one or more internal
 * GlassParams, which stay private (tuned against Apple on the bench).
 *
 * Rules, so values are easy to write:
 *  - sizes are whole numbers in px (`blur`, `edge`)
 *  - strengths are 0–1 (`bend`, `rim`, `gloss`, `dispersion`, `shadow`)
 *  - the light direction is whole degrees (`light`)
 * Transparency (frost) is deliberately not a setting: it comes from the
 * preset (`panel` vs `clear`) and the theme, so glass always reads as glass.
 */
import type { GlassParams } from './params.ts';

export interface GlassConfig {
  /** Backdrop blur, px. Whole number, 0–40. Default 6 (clear: 2). */
  blur?: number;
  /** How strongly the edge bends what is behind it, 0–1. 0.5 = Apple. */
  bend?: number;
  /** Width of the bending edge, px. Whole number, 0–80. Default 20. */
  edge?: number;
  /** Edge highlight (rim light) strength, 0–1. Default 0.3. */
  rim?: number;
  /** Soft gloss band inside the edge, 0–1. Default 0 (button: 0.45). */
  gloss?: number;
  /** Rainbow fringe at the bent edge, 0–1. Default 0.05. */
  dispersion?: number;
  /** Drop shadow strength, 0–1. Default 0.3 (dark: 0.5, clear: 0). */
  shadow?: number;
  /** Light direction for rim and gloss, degrees. 0 = from the top, -45 = top-left. */
  light?: number;
}

export type ConfigKey = keyof GlassConfig;

export interface ConfigSpec {
  key: ConfigKey;
  label: string;
  /** How the value is written: px and deg are whole numbers, unit is 0–1. */
  kind: 'px' | 'unit' | 'deg';
  min: number;
  max: number;
  /** One-line explanation for docs and tooltips. */
  help: string;
  /** Public value → internal params. */
  toParams(v: number): Partial<GlassParams>;
  /** Internal params → public value (to show a preset's defaults). */
  fromParams(p: GlassParams): number;
}

const BEND_MAX = 76; // px of backdrop shift at bend = 1 (Apple ≈ 38 → 0.5)
const RIM_MAX = 1.5;
const SHADOW_MAX = 0.4;

export const CONFIG_SPEC: readonly ConfigSpec[] = [
  {
    key: 'blur', label: 'Blur', kind: 'px', min: 0, max: 40,
    help: 'How frosted the backdrop is, in px.',
    toParams: (v) => ({ blur: v }), fromParams: (p) => p.blur,
  },
  {
    key: 'bend', label: 'Bend', kind: 'unit', min: 0, max: 1,
    help: 'How strongly the edge bends what is behind it. 0.5 matches Apple.',
    toParams: (v) => ({ refraction: v * BEND_MAX }), fromParams: (p) => p.refraction / BEND_MAX,
  },
  {
    key: 'edge', label: 'Edge width', kind: 'px', min: 0, max: 80,
    help: 'How far in from the border the bending reaches, in px.',
    toParams: (v) => ({ bezel: v }), fromParams: (p) => p.bezel,
  },
  {
    key: 'rim', label: 'Rim light', kind: 'unit', min: 0, max: 1,
    help: 'Brightness of the thin highlight along the edge.',
    toParams: (v) => ({ rim: v * RIM_MAX }), fromParams: (p) => p.rim / RIM_MAX,
  },
  {
    key: 'gloss', label: 'Gloss', kind: 'unit', min: 0, max: 1,
    help: 'Soft shine inside the edge on the side facing the light.',
    toParams: (v) => ({ gloss: v }), fromParams: (p) => p.gloss,
  },
  {
    key: 'dispersion', label: 'Dispersion', kind: 'unit', min: 0, max: 1,
    help: 'Rainbow fringe where the edge bends light.',
    toParams: (v) => ({ chromatic: v }), fromParams: (p) => p.chromatic,
  },
  {
    key: 'shadow', label: 'Shadow', kind: 'unit', min: 0, max: 1,
    help: 'Strength of the soft drop shadow under the glass.',
    toParams: (v) => ({ shadowOpacity: v * SHADOW_MAX }), fromParams: (p) => p.shadowOpacity / SHADOW_MAX,
  },
  {
    key: 'light', label: 'Light angle', kind: 'deg', min: -180, max: 180,
    help: 'Where the light comes from, in degrees. 0 = top, -45 = top-left.',
    toParams: (v) => ({ rimAngle: v }), fromParams: (p) => p.rimAngle,
  },
];

const SPEC_BY_KEY = new Map(CONFIG_SPEC.map((s) => [s.key, s]));

export function configSpec(key: ConfigKey): ConfigSpec {
  return SPEC_BY_KEY.get(key)!;
}

/** Clamp and round a public value the way it is meant to be written. */
export function normalizeConfigValue(key: ConfigKey, v: number): number | undefined {
  if (!Number.isFinite(v)) return undefined;
  const s = configSpec(key);
  const c = Math.min(s.max, Math.max(s.min, v));
  return s.kind === 'unit' ? Math.round(c * 100) / 100 : Math.round(c);
}

/** Public settings → internal params. Unknown or invalid values are ignored. */
export function configToParams(config: GlassConfig): Partial<GlassParams> {
  const out: Partial<GlassParams> = {};
  for (const s of CONFIG_SPEC) {
    const raw = config[s.key];
    if (raw === undefined) continue;
    const v = normalizeConfigValue(s.key, raw);
    if (v !== undefined) Object.assign(out, s.toParams(v));
  }
  return out;
}

/** The public values a set of internal params corresponds to (e.g. a preset's defaults). */
export function paramsToConfig(p: GlassParams): Required<GlassConfig> {
  const out = {} as Required<GlassConfig>;
  for (const s of CONFIG_SPEC) out[s.key] = normalizeConfigValue(s.key, s.fromParams(p)) ?? 0;
  return out;
}
