import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, PARAM_SCHEMA, PRESETS, isPresetName, resolveParams } from './params.ts';

describe('presets', () => {
  it('only use known param keys with values inside sane ranges', () => {
    for (const [name, preset] of Object.entries(PRESETS)) {
      for (const theme of ['light', 'dark'] as const) {
        for (const [k, v] of Object.entries(preset[theme])) {
          expect(k in DEFAULT_PARAMS, `${name}.${theme}.${k}`).toBe(true);
          if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });

  it('defaults to the panel preset, and explicit options win', () => {
    expect(resolveParams({}).blur).toBe(PRESETS.panel.light.blur);
    expect(resolveParams({ blur: 3 }).blur).toBe(3);
    expect(resolveParams({ preset: 'button' }).gloss).toBeGreaterThan(0);
    expect(resolveParams({ preset: 'button', gloss: 0 }).gloss).toBe(0);
  });

  it('picks the theme variant', () => {
    expect(resolveParams({ preset: 'panel' }, 'dark').rimWhite).toBe(PRESETS.panel.dark.rimWhite);
    expect(resolveParams({ preset: 'panel', theme: 'dark' }).rimWhite).toBe(PRESETS.panel.dark.rimWhite);
  });

  it('applies fallback adjustments only in the fallback tier, under explicit options', () => {
    const full = resolveParams({ preset: 'panel' });
    const fb = resolveParams({ preset: 'panel', tier: 'fallback' });
    expect(full.glow).toBe(0);
    expect(fb.glow).toBe(PRESETS.panel.fallback?.light?.glow);
    expect(resolveParams({ preset: 'panel', tier: 'fallback', theme: 'dark' }).blur).toBe(PRESETS.panel.fallback?.dark?.blur);
    expect(resolveParams({ preset: 'panel', tier: 'fallback', blur: 3 }).blur).toBe(3);
  });

  it('recognises preset names', () => {
    expect(isPresetName('pill')).toBe(true);
    expect(isPresetName('toString')).toBe(false);
    expect(isPresetName('nope')).toBe(false);
  });

  it('schema lists gloss', () => {
    expect(PARAM_SCHEMA.some((s) => s.key === 'gloss')).toBe(true);
  });
});

import { frostScale } from './attach.ts';
describe('frostScale', () => {
  it('is 1 near the 200px calibration size and lower for small glass', () => {
    expect(frostScale(320, 200)).toBeCloseTo(1, 1);
    expect(frostScale(240, 64)).toBeCloseTo(0.886, 3);
    expect(frostScale(5, 5)).toBe(0.75);
    expect(frostScale(2000, 2000)).toBe(1.05);
  });
});

import { bezelScale } from './attach.ts';
describe('bezelScale', () => {
  it('narrows the bend zone on small glass, ~1 at 200px', () => {
    expect(bezelScale(320, 200)).toBeCloseTo(1, 1);
    expect(bezelScale(240, 64)).toBeCloseTo(0.79, 3);
  });
});
