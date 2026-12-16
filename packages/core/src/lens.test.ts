import { describe, expect, it } from 'vitest';
import { buildLensMaps, refractionCurve, roundedRectSdf, smoothCorner, surfaceHeight } from './lens.ts';

const shape = { width: 200, height: 100, radius: 20 };

describe('roundedRectSdf', () => {
  it('is negative inside, positive outside, ~0 on the edge', () => {
    expect(roundedRectSdf(100, 50, shape).d).toBeLessThan(0);
    expect(roundedRectSdf(-5, 50, shape).d).toBeGreaterThan(0);
    expect(Math.abs(roundedRectSdf(0, 50, shape).d)).toBeLessThan(1e-9);
  });
  it('normals point outward', () => {
    expect(roundedRectSdf(2, 50, shape).nx).toBe(-1);
    expect(roundedRectSdf(100, 98, shape).ny).toBe(1);
    const c = roundedRectSdf(3, 3, shape);
    expect(c.nx).toBeLessThan(0);
    expect(c.ny).toBeLessThan(0);
  });
});

describe('surface', () => {
  it('rises from 0 at the rim to 1 at the flat top', () => {
    expect(surfaceHeight(0, 3)).toBe(0);
    expect(surfaceHeight(1, 3)).toBe(1);
    expect(surfaceHeight(0.5, 3)).toBeGreaterThan(0.5);
  });
  it('refraction is strongest at the rim and fades to zero', () => {
    expect(refractionCurve(0, 3)).toBeCloseTo(1, 1);
    expect(refractionCurve(1, 3)).toBeLessThan(0.05);
  });
});

describe('buildLensMaps', () => {
  it('leaves the flat interior undisplaced', () => {
    const m = buildLensMaps(shape, { bezel: 10, refraction: 12, profile: 3, rimAngle: 0, rimSharpness: 3, rimWidth: 1.5, rimDirection: 0 });
    const i = (50 * 200 + 100) * 4;
    expect(m.displacement[i]).toBe(128);
    expect(m.displacement[i + 1]).toBe(128);
    expect(m.specular[i + 3]).toBe(0);
  });
  it('samples inward near the left edge (positive refraction)', () => {
    const m = buildLensMaps(shape, { bezel: 10, refraction: 12, profile: 3, rimAngle: 0, rimSharpness: 3, rimWidth: 1.5, rimDirection: 0 });
    const i = (50 * 200 + 1) * 4;
    expect(m.displacement[i]).toBeGreaterThan(128);
  });
});

describe('buildLensMaps scale', () => {
  it('renders at device resolution', () => {
    const m = buildLensMaps(shape, { bezel: 10, refraction: 12, profile: 3, rimAngle: 0, rimSharpness: 3, rimWidth: 1.5, rimDirection: 0 }, 3);
    expect(m.width).toBe(600);
    expect(m.height).toBe(300);
  });
});

describe('gloss map', () => {
  const shape = { width: 80, height: 80, radius: 40 };
  const base = { bezel: 40, refraction: 10, profile: 2, rimAngle: 0, rimSharpness: 1, rimWidth: 1, rimDirection: 0 };
  const alpha = (m: Uint8ClampedArray | null, x: number, y: number): number => m![(y * 80 + x) * 4 + 3]!;

  it('is not built when gloss is off', () => {
    expect(buildLensMaps(shape, base).gloss).toBeNull();
    expect(buildLensMaps(shape, { ...base, gloss: 0 }).gloss).toBeNull();
  });

  it('is brighter on the light-facing side than opposite, and dark in the centre', () => {
    const { gloss } = buildLensMaps(shape, { ...base, gloss: 1 });
    // Light from the top: band ~30% into the bezel from each edge.
    const top = alpha(gloss, 40, 12);
    const bottom = alpha(gloss, 40, 67);
    expect(top).toBeGreaterThan(150);
    expect(bottom).toBeGreaterThan(20);
    expect(bottom).toBeLessThan(top);
    expect(alpha(gloss, 40, 40)).toBeLessThan(10);
  });

  it('clamps a huge bezel to half the shape', () => {
    const a = buildLensMaps(shape, { ...base, bezel: 999, gloss: 1 });
    const b = buildLensMaps(shape, { ...base, bezel: 40, gloss: 1 });
    expect(a.displacement).toEqual(b.displacement);
  });
});

describe('continuous corners', () => {
  it('leaves plain corners alone at 0 smoothing', () => {
    expect(smoothCorner(32, 0, 320, 200)).toEqual({ radius: 32, exponent: 2 });
  });

  it('stretches the curve but keeps the 45° point of the plain corner', () => {
    const c = smoothCorner(32, 0.6, 320, 200);
    expect(c.radius).toBeCloseTo(51.2, 5);
    expect(c.exponent).toBeGreaterThan(2);
    // 45° point on both curves: distance from the element corner along the diagonal.
    const shape = { width: 320, height: 200, radius: c.radius, exponent: c.exponent };
    const circle = { width: 320, height: 200, radius: 32 };
    const t = (Math.SQRT2 - 1) * 32 / Math.SQRT2; // inset of a circle-r corner at 45°, per axis
    expect(Math.abs(roundedRectSdf(t, t, shape).d)).toBeLessThan(0.05);
    expect(Math.abs(roundedRectSdf(t, t, circle).d)).toBeLessThan(0.05);
  });

  it('falls back to a circle when the shape has no room (capsule)', () => {
    expect(smoothCorner(32, 0.6, 240, 64).exponent).toBe(2);
  });

  it('gives unit normals on a superellipse corner', () => {
    const { nx, ny } = roundedRectSdf(5, 9, { width: 320, height: 200, radius: 51.2, exponent: 3.4 });
    expect(Math.hypot(nx, ny)).toBeCloseTo(1, 6);
    expect(nx).toBeLessThan(0);
    expect(ny).toBeLessThan(0);
  });
});
