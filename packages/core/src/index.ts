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
export { buildLensMaps, roundedRectSdf, smoothCorner, surfaceHeight, refractionCurve, type Shape } from './lens.ts';
export {
  CONFIG_SPEC,
  configSpec,
  configToParams,
  normalizeConfigValue,
  paramsToConfig,
  type ConfigKey,
  type ConfigSpec,
  type GlassConfig,
} from './config.ts';
export { bezelScale, frostScale } from './attach.ts';
export { applyAccessibility, readAccessibility, watchAccessibility, type AccessibilityPrefs } from './accessibility.ts';
