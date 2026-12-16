import { describe, expect, it } from 'vitest';
import { CONFIG_SPEC, configToParams, normalizeConfigValue, paramsToConfig } from './config.ts';
import { PRESETS, resolveParams } from './params.ts';

describe('public config', () => {
  it('maps every setting onto internal params and back', () => {
    const p = resolveParams({});
    const cfg = paramsToConfig(p);
    for (const s of CONFIG_SPEC) {
      const back = s.fromParams({ ...p, ...s.toParams(cfg[s.key]) });
      expect(back).toBeCloseTo(cfg[s.key], 1);
    }
  });

  it('presets read as easy numbers', () => {
    const cfg = paramsToConfig(resolveParams({}));
    expect(cfg).toMatchObject({ blur: 6, bend: 0.5, edge: 20, shadow: 0.3, light: 0 });
    expect(Number.isInteger(cfg.blur) && Number.isInteger(cfg.edge)).toBe(true);
  });

  it('rounds px to whole numbers and 0–1 to hundredths, and clamps', () => {
    expect(normalizeConfigValue('blur', 6.4)).toBe(6);
    expect(normalizeConfigValue('rim', 0.333)).toBe(0.33);
    expect(normalizeConfigValue('shadow', 4)).toBe(1);
    expect(normalizeConfigValue('blur', Number.NaN)).toBeUndefined();
  });

  it('public settings win over the preset and raw params', () => {
    const p = resolveParams({ preset: 'clear', params: { blur: 20 }, blur: 3 });
    expect(p.blur).toBe(3);
    expect(p.tintAmount).toBe(PRESETS.clear.light.tintAmount);
  });

  it('has no transparency setting', () => {
    expect(Object.keys(configToParams({ blur: 1, bend: 1, edge: 1, rim: 1, gloss: 1, dispersion: 1, shadow: 1, light: 1 }))).not.toContain('tintAmount');
  });
});
