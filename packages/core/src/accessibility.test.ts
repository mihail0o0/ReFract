import { describe, expect, it } from 'vitest';
import { applyAccessibility, readAccessibility } from './accessibility.ts';
import { resolveParams } from './params.ts';

describe('accessibility', () => {
  const clear = resolveParams({ preset: 'clear' });

  it('leaves params alone when nothing is asked', () => {
    expect(applyAccessibility(clear, {}, 'light')).toEqual(clear);
  });

  it('reduced transparency makes even clear glass opaque and frosty', () => {
    const p = applyAccessibility(clear, { reduceTransparency: true }, 'light');
    expect(p.tintAmount).toBeGreaterThanOrEqual(0.9);
    expect(p.blur).toBeGreaterThanOrEqual(12);
    expect(p.chromatic).toBe(0);
    // Shape and bend stay.
    expect(p.refraction).toBe(clear.refraction);
  });

  it('increased contrast adds an outline and more frost', () => {
    const p = applyAccessibility(clear, { increaseContrast: true }, 'dark');
    expect(p.outline).toBe(1);
    expect(p.tintAmount).toBeGreaterThanOrEqual(0.75);
  });

  it('never lowers frost that is already higher', () => {
    const thick = { ...clear, tintAmount: 0.95 };
    expect(applyAccessibility(thick, { reduceTransparency: true }, 'light').tintAmount).toBe(0.95);
  });

  it('reads system settings, explicit overrides win, and works without a window', () => {
    const win = { matchMedia: (q: string) => ({ matches: q.includes('contrast') }) } as unknown as Window;
    expect(readAccessibility(win)).toEqual({ reduceTransparency: false, increaseContrast: true, reduceMotion: false });
    expect(readAccessibility(win, { increaseContrast: false, reduceMotion: true }).increaseContrast).toBe(false);
    expect(readAccessibility(null)).toEqual({ reduceTransparency: false, increaseContrast: false, reduceMotion: false });
  });
});
