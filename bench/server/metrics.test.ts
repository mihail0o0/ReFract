import { describe, expect, it } from 'vitest';
import { compare, deltaE2000, rgbToLab } from './metrics';
import type { Device, Scene } from '../src/scene';

describe('deltaE2000', () => {
  it('is 0 for identical colours and matches a known reference pair', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 2.6772, -79.7751])).toBe(0);
    // Sharma et al. test data, pair 1: ΔE00 = 2.0425
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
  });
  it('white vs black is large', () => {
    expect(deltaE2000(rgbToLab(255, 255, 255), rgbToLab(0, 0, 0))).toBeGreaterThan(90);
  });
});

describe('compare', () => {
  const device: Device = { name: 't', width: 40, height: 40, scale: 1 };
  const scene: Scene = {
    id: 't',
    title: 't',
    background: '',
    appearance: 'light',
    glass: { x: 10, y: 10, width: 20, height: 20, radius: 4, variant: 'regular' },
  };
  const img = (v: number) => ({ width: 40, height: 40, data: new Uint8ClampedArray(40 * 40 * 4).fill(v) });

  it('identical images score 100', () => {
    const { score } = compare(img(128), img(128), scene, device);
    expect(score.score).toBeCloseTo(100, 5);
    expect(score.regions.all.mismatch).toBe(0);
  });
  it('different images score lower', () => {
    const { score } = compare(img(128), img(200), scene, device);
    expect(score.score).toBeLessThan(90);
    expect(score.regions.all.mismatch).toBe(1);
  });
});
