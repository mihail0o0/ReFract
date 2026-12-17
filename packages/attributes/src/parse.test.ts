import { describe, expect, it } from 'vitest';
import { resolveParams } from '@remenex/refract-core';
import { parseAttributes, parseConfigValue } from './parse.ts';

const getter = (attrs: Record<string, string>) => (name: string) => attrs[name] ?? null;

describe('parseConfigValue', () => {
  it('reads whole px numbers, with or without the unit', () => {
    expect(parseConfigValue('blur', '8')).toBe(8);
    expect(parseConfigValue('blur', '8px')).toBe(8);
    expect(parseConfigValue('blur', '7.6')).toBe(8);
  });
  it('reads 0–1 strengths as numbers, percentages or words', () => {
    expect(parseConfigValue('bend', '0.6')).toBe(0.6);
    expect(parseConfigValue('bend', '60%')).toBe(0.6);
    expect(parseConfigValue('bend', 'strong')).toBe(0.75);
    expect(parseConfigValue('shadow', 'none')).toBe(0);
  });
  it('clamps out-of-range values instead of breaking', () => {
    expect(parseConfigValue('bend', '3')).toBe(1);
    expect(parseConfigValue('blur', '-5')).toBe(0);
  });
  it('reads light as degrees or a side', () => {
    expect(parseConfigValue('light', '-45')).toBe(-45);
    expect(parseConfigValue('light', 'top-left')).toBe(-45);
  });
  it('rejects garbage', () => {
    expect(parseConfigValue('blur', 'lots')).toBeUndefined();
    expect(parseConfigValue('bend', '')).toBeUndefined();
  });
});

describe('parseAttributes', () => {
  it('zero config gives no options (panel defaults)', () => {
    expect(parseAttributes(getter({ 'rmx-refract': '' }))).toEqual({ options: {}, warnings: [] });
  });

  it('reads preset, settings, tint, theme and tier', () => {
    const { options, warnings } = parseAttributes(
      getter({
        'rmx-refract': 'pill',
        'rmx-refract-bend': '0.6',
        'rmx-refract-blur': '10',
        'rmx-refract-light': 'top-left',
        'rmx-refract-tint': '#ff4a1c',
        'rmx-refract-theme': 'dark',
        'rmx-refract-tier': 'fallback',
      }),
    );
    expect(warnings).toEqual([]);
    expect(options).toEqual({ preset: 'pill', bend: 0.6, blur: 10, light: -45, tint: '#ff4a1c', theme: 'dark', tier: 'fallback' });
  });

  it('warns about unknown presets and unreadable values', () => {
    const { options, warnings } = parseAttributes(getter({ 'rmx-refract': 'bubble-tea', 'rmx-refract-blur': 'lots' }));
    expect(options).toEqual({});
    expect(warnings).toHaveLength(2);
  });

  it('settings change the glass the way the docs say', () => {
    const { options } = parseAttributes(getter({ 'rmx-refract-bend': '1', 'rmx-refract-shadow': '0' }));
    const p = resolveParams(options);
    expect(p.refraction).toBe(76);
    expect(p.shadowOpacity).toBe(0);
    // Untouched settings keep the preset's tuned values.
    expect(p.blur).toBe(resolveParams({}).blur);
  });
});
