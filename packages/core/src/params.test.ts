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

  it('recognises preset names', () => {
    expect(isPresetName('pill')).toBe(true);
    expect(isPresetName('toString')).toBe(false);
    expect(isPresetName('nope')).toBe(false);
  });

  it('schema lists gloss', () => {
    expect(PARAM_SCHEMA.some((s) => s.key === 'gloss')).toBe(true);
  });
});
