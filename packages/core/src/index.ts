export { attach, type RefractInstance } from './attach.ts';
export {
  DEFAULT_PARAMS,
  PARAM_SCHEMA,
  PRESETS,
  isPresetName,
  resolveParams,
  type AttachOptions,
  type GlassParams,
  type ParamSpec,
  type Preset,
  type PresetName,
  type Theme,
  type Tier,
} from './params.ts';
export { buildLensMaps, roundedRectSdf, surfaceHeight, refractionCurve, type Shape } from './lens.ts';
